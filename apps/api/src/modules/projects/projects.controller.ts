import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  UseInterceptors,
  UploadedFiles,
  UploadedFile,
  Res,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { FileFieldsInterceptor, FilesInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { extname, join } from 'path';
import { existsSync } from 'fs';
import { Response } from 'express';
import { ProjectsService } from './projects.service';
import { WordParserService } from './word-parser.service';
import { SamplesService } from './samples.service';
import { PhotosService } from './photos.service';
import { PresentationService } from './presentation.service';
import { ProgramIeiService } from './program-iei.service';
import { ExcelService } from '../excel/excel.service';
import { WordService } from '../word/word.service';
import { DistanceService } from '../distance/distance.service';
import { AiService } from '../ai/ai.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateSampleDto } from './dto/create-sample.dto';
import { CreateProjectDto, UpdateProjectAddressDto, UpdateSampleDto, UpdatePhotoDto, ReorderPhotosDto, GenerateAlbumDto, UpdateProgramIeiDto, UpdatePlatformCoordinatesDto, CreatePhotoAlbumDto, UpdatePhotoAlbumDto } from './dto/project.dto';

// Multer config для документов Word
const documentsStorage = diskStorage({
  destination: join(process.cwd(), 'uploads'),
  filename: (req, file, callback) => {
    const uniqueName = `${uuidv4()}${extname(file.originalname)}`;
    callback(null, uniqueName);
  },
});

const documentsFilter = (req: Express.Request, file: Express.Multer.File, callback: (error: Error | null, acceptFile: boolean) => void) => {
  const allowedMimes = [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
  ];
  if (allowedMimes.includes(file.mimetype)) {
    callback(null, true);
  } else {
    callback(new Error('Разрешены только файлы Word (.doc, .docx)'), false);
  }
};

@Controller('projects')
@UseGuards(JwtAuthGuard)
export class ProjectsController {
  constructor(
    private projectsService: ProjectsService,
    private wordParserService: WordParserService,
    private samplesService: SamplesService,
    private photosService: PhotosService,
    private presentationService: PresentationService,
    private programIeiService: ProgramIeiService,
    private excelService: ExcelService,
    private wordService: WordService,
    private distanceService: DistanceService,
    private aiService: AiService,
  ) {}

  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'tz', maxCount: 1 },
        { name: 'order', maxCount: 1 },
      ],
      {
        storage: documentsStorage,
        fileFilter: documentsFilter,
      },
    ),
  )
  async create(
    @Request() req: { user: { userId: string } },
    @Body() dto: CreateProjectDto,
    @UploadedFiles()
    files: { tz?: Express.Multer.File[]; order?: Express.Multer.File[] },
  ) {
    return this.projectsService.create(dto, files, req.user.userId);
  }

  @Get('dashboard-stats')
  async getDashboardStats(@Request() req: { user: { userId: string } }) {
    return this.projectsService.getDashboardStats(req.user.userId);
  }

  @Get()
  async findAll(@Request() req: { user: { userId: string } }) {
    return this.projectsService.findAll(req.user.userId);
  }

  @Get(':id')
  async findById(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.projectsService.findById(id, req.user.userId);
  }

  @Patch(':id')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'tz', maxCount: 1 },
        { name: 'order', maxCount: 1 },
      ],
      {
        storage: documentsStorage,
        fileFilter: documentsFilter,
      },
    ),
  )
  async update(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: Partial<CreateProjectDto>,
    @UploadedFiles()
    files: { tz?: Express.Multer.File[]; order?: Express.Multer.File[] },
  ) {
    return this.projectsService.update(id, dto, files, req.user.userId);
  }

  @Patch(':id/address')
  async updateAddress(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: UpdateProjectAddressDto,
  ) {
    return this.projectsService.updateAddress(id, dto.objectAddress, req.user.userId);
  }

  @Delete(':id')
  async delete(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.projectsService.delete(id, req.user.userId);
  }

  // Парсинг документов проекта
  @Get(':id/parse')
  async parseDocuments(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);

    const result: {
      tz?: Awaited<ReturnType<WordParserService['parseDocument']>>;
      order?: Awaited<ReturnType<WordParserService['parseDocument']>>;
    } = {};

    if (project.tzFileUrl) {
      result.tz = await this.wordParserService.parseDocument(project.tzFileUrl);
    }

    if (project.orderFileUrl) {
      result.order = await this.wordParserService.parseDocument(
        project.orderFileUrl,
      );
    }

    return result;
  }

  // Скачивание файла
  @Get(':id/files/:type')
  async downloadFile(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('type') type: 'tz' | 'order',
    @Res() res: Response,
  ) {
    if (type !== 'tz' && type !== 'order') {
      throw new NotFoundException('Неверный тип файла');
    }

    const { path, fileName } = await this.projectsService.getFilePath(
      id,
      type,
      req.user.userId,
    );

    const name = fileName || 'document.docx';
    res.set({
      'Content-Disposition': `attachment; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    res.sendFile(path);
  }

  // Обновить количество услуги по row
  @Patch(':id/service-quantity')
  async updateServiceQuantity(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() body: { row: number; quantity: number | string },
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    if (!project.canEdit) throw new NotFoundException('Нет прав');
    return this.projectsService.updateServiceQuantity(id, body.row, body.quantity);
  }

  // Повторная обработка документов
  @Post(':id/reprocess')
  async reprocessDocuments(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.projectsService.reprocessDocuments(id, req.user.userId);
  }

  // Перегенерация проекта из обновленного ТЗ (без перегенерации проб)
  @Post(':id/regenerate-from-tz')
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'tz', maxCount: 1 }],
      {
        storage: documentsStorage,
        fileFilter: documentsFilter,
      },
    ),
  )
  async regenerateFromTz(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @UploadedFiles()
    files: { tz?: Express.Multer.File[] },
  ) {
    const tzFile = files?.tz?.[0];
    if (!tzFile) {
      throw new NotFoundException('Файл ТЗ не загружен');
    }
    return this.projectsService.regenerateFromTz(id, tzFile, req.user.userId);
  }

  // Перегенерация проекта из нового поручения (с перегенерацией проб)
  @Post(':id/regenerate-from-order')
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'order', maxCount: 1 }],
      {
        storage: documentsStorage,
        fileFilter: documentsFilter,
      },
    ),
  )
  async regenerateFromOrder(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @UploadedFiles()
    files: { order?: Express.Multer.File[] },
  ) {
    const orderFile = files?.order?.[0];
    if (!orderFile) {
      throw new NotFoundException('Файл поручения не загружен');
    }
    return this.projectsService.regenerateFromOrder(id, orderFile, req.user.userId);
  }

  // Создание дочернего проекта (допотбор)
  @Post(':id/create-child')
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'order', maxCount: 1 }],
      {
        storage: documentsStorage,
        fileFilter: documentsFilter,
      },
    ),
  )
  async createChildProject(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: { name: string },
    @UploadedFiles()
    files: { order?: Express.Multer.File[] },
  ) {
    const orderFile = files?.order?.[0];
    if (!orderFile) {
      throw new NotFoundException('Файл поручения не загружен');
    }
    if (!dto.name) {
      throw new NotFoundException('Название проекта не указано');
    }
    return this.projectsService.createChildProject(id, dto.name, orderFile, req.user.userId);
  }

  // Получить список дочерних проектов (допотборов)
  @Get(':id/children')
  async getChildProjects(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.projectsService.getChildProjects(id, req.user.userId);
  }

  // Установить даты документов
  @Post(':id/document-dates')
  async setDocumentDates(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: { 
      ilcRequestDate?: string; 
      fmbaRequestDate?: string; 
      samplingDate?: string;
    },
  ) {
    console.log('setDocumentDates called with dto:', dto);
    try {
      const result = await this.projectsService.setDocumentDates(id, {
        ilcRequestDate: dto.ilcRequestDate ? new Date(dto.ilcRequestDate) : undefined,
        fmbaRequestDate: dto.fmbaRequestDate ? new Date(dto.fmbaRequestDate) : undefined,
        samplingDate: dto.samplingDate ? new Date(dto.samplingDate) : undefined,
      }, req.user.userId);
      console.log('setDocumentDates success');
      return result;
    } catch (error) {
      console.error('setDocumentDates error:', error);
      throw error;
    }
  }

  // Обновить метеоданные
  @Post(':id/refresh-weather')
  async refreshWeather(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    return this.projectsService.refreshWeather(id, req.user.userId);
  }

  // Генерация Excel (все листы или выборочно по mode)
  @Post(':id/generate-excel')
  async generateExcel(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: { mode?: 'full' | 'acts' | 'requests' | 'tags' | 'field-tables' },
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);

    // Генерируем Excel (полностью или частично по режиму)
    const result = await this.excelService.generateFullExcel({
      projectId: id,
      userId: req.user.userId,
      mode: dto?.mode || 'full',
    });

    return {
      fileName: result.fileName,
      downloadUrl: `/generated/${result.fileName}`,
      objectPurpose: result.objectPurpose,
      services: result.services,
    };
  }

  // Скачивание сгенерированного Excel
  @Get(':id/excel/:fileName')
  async downloadExcel(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);

    const { path, exists } = await this.excelService.getGeneratedFile(fileName);

    if (!exists) {
      throw new NotFoundException('Файл не найден');
    }

    res.download(path, fileName);
  }

  // Генерация заявки ФМБА на микробиологию (Word)
  @Post(':id/generate-fmba')
  async generateFmbaRequest(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);

    const result = await this.wordService.generateFmbaRequest({
      projectId: id,
      userId: req.user.userId,
    });

    if (!result) {
      return {
        success: false,
        message: 'Нет проб микробиологии для генерации заявки ФМБА',
      };
    }

    return {
      success: true,
      fileName: result.fileName,
      downloadUrl: `/generated/${result.fileName}`,
    };
  }

  // Генерация программы ИЭИ (Word)
  @Post(':id/generate-program-iei')
  async generateProgramIei(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    // Проверяем доступ к проекту
    const project = await this.projectsService.findById(id, req.user.userId);

    // Запрещаем генерацию программы ИЭИ для допотборов — она общая с родительским проектом
    if (project.parentProjectId) {
      throw new BadRequestException(
        'Программа ИЭИ генерируется только для основного проекта. Для допотбора используйте программу родительского проекта.',
      );
    }

    const result = await this.wordService.generateProgramIei({
      projectId: id,
      userId: req.user.userId,
    });

    return {
      success: true,
      fileName: result.fileName,
      downloadUrl: `/generated/${result.fileName}`,
    };
  }

  @Post(':id/generate-report-iei')
  async generateReportIei(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);

    if (project.parentProjectId) {
      throw new BadRequestException(
        'Отчёт ИЭИ генерируется только для основного проекта. Для допотбора используйте отчёт родительского проекта.',
      );
    }

    const result = await this.wordService.generateReportIei({
      projectId: id,
      userId: req.user.userId,
    });

    return {
      success: true,
      fileName: result.fileName,
      downloadUrl: `/generated/${result.fileName}`,
    };
  }

  // Генерация программы ИГМИ (Word)
  @Post(':id/generate-program-igmi')
  async generateProgramIgmi(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    // Проверяем доступ к проекту
    const project = await this.projectsService.findById(id, req.user.userId);

    // Запрещаем генерацию программы ИГМИ для допотборов — она общая с родительским проектом
    if (project.parentProjectId) {
      throw new BadRequestException(
        'Программа ИГМИ генерируется только для основного проекта. Для допотбора используйте программу родительского проекта.',
      );
    }

    const result = await this.wordService.generateProgramIgmi({
      projectId: id,
      userId: req.user.userId,
    });

    return {
      success: true,
      fileName: result.fileName,
      downloadUrl: `/generated/${result.fileName}`,
    };
  }

  // Скачивание сгенерированного Word
  @Get(':id/word/:fileName')
  async downloadWord(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);

    const { path, exists } = await this.wordService.getGeneratedFile(fileName);

    if (!exists) {
      throw new NotFoundException('Файл не найден');
    }

    res.download(path, fileName);
  }

  // ============ ПЛОЩАДКИ ============

  @Get(':id/platforms')
  async getPlatforms(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.samplesService.getPlatformsByProject(id);
  }

  @Patch(':id/platforms/:platformId/coordinates')
  async updatePlatformCoordinates(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('platformId') platformId: string,
    @Body() dto: UpdatePlatformCoordinatesDto,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.samplesService.updatePlatformCoordinates(platformId, dto);
  }

  @Post(':id/platforms/:platformId/collect')
  async collectPlatformSamples(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('platformId') platformId: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.samplesService.collectPlatformSamples(platformId, req.user.userId);
  }

  @Patch(':id/platforms/:platformId/description')
  async setPlatformDescription(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('platformId') platformId: string,
    @Body() dto: { description: string },
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.samplesService.setPlatformDescription(platformId, dto.description);
  }

  // ============ РАБОТА С ПРОБАМИ ============

  // Получить все пробы проекта
  @Get(':id/samples')
  async getSamples(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);
    
    return this.samplesService.getSamplesByProject(id);
  }

  // Добавить пробу вручную
  @Post(':id/samples')
  async createSample(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: CreateSampleDto,
  ) {
    return this.samplesService.createSample(id, req.user.userId, dto);
  }

  // Обновить пробу (описание, координаты)
  @Patch(':id/samples/:sampleId')
  async updateSample(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('sampleId') sampleId: string,
    @Body() dto: UpdateSampleDto,
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);
    
    return this.samplesService.updateSample(sampleId, dto);
  }

  // Отметить пробу как собранную
  @Post(':id/samples/:sampleId/collect')
  async collectSample(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('sampleId') sampleId: string,
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);
    
    return this.samplesService.markAsCollected(sampleId, req.user.userId);
  }

  // Перегенерировать пробы (удаляет старые и создаёт новые)
  @Post(':id/regenerate-samples')
  async regenerateSamples(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    
    if (!project.canEdit) {
      throw new NotFoundException('Нет прав на редактирование проекта');
    }
    
    // Перезапускаем обработку документов (генерация проб внутри)
    await this.projectsService.reprocessDocuments(id, req.user.userId);
    
    return this.samplesService.getSamplesByProject(id);
  }

  // ============ РАБОТА С ФОТОГРАФИЯМИ ============

  // ============ ПОДАЛЬБОМЫ ============

  @Get(':id/photo-albums')
  async getPhotoAlbums(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.photosService.getAlbums(id);
  }

  @Post(':id/photo-albums')
  async createPhotoAlbum(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: CreatePhotoAlbumDto,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    if (!project.canEditPhotos) throw new NotFoundException('Нет прав');
    return this.photosService.createAlbum(id, dto.name);
  }

  @Patch(':id/photo-albums/:albumId')
  async renamePhotoAlbum(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('albumId') albumId: string,
    @Body() dto: UpdatePhotoAlbumDto,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    if (!project.canEditPhotos) throw new NotFoundException('Нет прав');
    return this.photosService.renameAlbum(albumId, dto.name);
  }

  @Delete(':id/photo-albums/:albumId')
  async deletePhotoAlbum(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('albumId') albumId: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    if (!project.canEditPhotos) throw new NotFoundException('Нет прав');
    return this.photosService.deleteAlbum(albumId);
  }

  // ============ ФОТОМАТЕРИАЛЫ ============

  @Get(':id/photos')
  async getPhotos(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Query('albumId') albumId?: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    if (albumId === 'null') return this.photosService.getPhotosByProject(id, null);
    if (albumId) return this.photosService.getPhotosByProject(id, albumId);
    return this.photosService.getPhotosByProject(id);
  }

  @Post(':id/photos')
  @UseInterceptors(FilesInterceptor('photos', 50))
  async uploadPhotos(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Body() body: { albumId?: string },
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    if (!project.canEditPhotos) throw new NotFoundException('Нет прав на редактирование проекта');
    if (!files || files.length === 0) throw new BadRequestException('Файлы не загружены.');

    const albumId = body?.albumId || undefined;
    return this.photosService.uploadPhotos(id, files, req.user.userId, albumId);
  }

  // Обновить данные фото
  @Patch(':id/photos/:photoId')
  async updatePhoto(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Body() dto: UpdatePhotoDto,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    
    if (!project.canEditPhotos) {
      throw new NotFoundException('Нет прав на редактирование проекта');
    }

    return this.photosService.updatePhoto(photoId, {
      description: dto.description,
      photoDate: dto.photoDate ? new Date(dto.photoDate) : undefined,
      latitude: dto.latitude,
      longitude: dto.longitude,
    });
  }

  @Post(':id/photos/:photoId/voice-description')
  @UseInterceptors(FileInterceptor('audio'))
  async voiceDescription(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.projectsService.findById(id, req.user.userId);

    if (!file) {
      throw new BadRequestException('Аудиофайл не передан');
    }

    const transcription = await this.aiService.transcribeAudio(file.buffer, file.mimetype || 'audio/webm');

    if (!transcription) {
      throw new BadRequestException('Не удалось расшифровать аудио');
    }

    const photo = await this.photosService.updatePhoto(photoId, {
      description: transcription,
    });

    return { transcription, photo };
  }

  // Изменить порядок фото
  @Patch(':id/photos-reorder')
  async reorderPhotos(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: ReorderPhotosDto,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    
    if (!project.canEditPhotos) {
      throw new NotFoundException('Нет прав на редактирование проекта');
    }

    return this.photosService.reorderPhotos(id, dto.orders);
  }

  // Удалить фото
  @Delete(':id/photos/:photoId')
  async deletePhoto(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('photoId') photoId: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);
    
    if (!project.canEditPhotos) {
      throw new NotFoundException('Нет прав на редактирование проекта');
    }

    return this.photosService.deletePhoto(photoId);
  }

  // Скачать оригинал фото (с именем "Название объекта_001.jpg")
  @Get(':id/photos/:photoId/original')
  async downloadOriginal(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Res() res: Response,
  ) {
    // Проверяем доступ к проекту
    const project = await this.projectsService.findById(id, req.user.userId);

    // Получаем фото и его индекс для правильного нейминга
    const photos = await this.photosService.getPhotosByProject(id);
    const photoIndex = photos.findIndex((p: { id: string }) => p.id === photoId);
    
    if (photoIndex === -1) {
      throw new NotFoundException('Фото не найдено');
    }

    const photo = photos[photoIndex];
    const filePath = this.photosService.getOriginalPath(id, photo.filename);

    if (!existsSync(filePath)) {
      throw new NotFoundException('Файл не найден');
    }

    // Формируем имя файла: "Название объекта_001.jpg"
    const ext = photo.filename.substring(photo.filename.lastIndexOf('.'));
    const downloadName = this.photosService.getDownloadFilename(project.name, photoIndex + 1, ext);

    // Устанавливаем заголовки для скачивания с правильным именем
    res.set({
      'Content-Disposition': `attachment; filename="${encodeURIComponent(downloadName)}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
      'Content-Type': 'image/jpeg',
    });
    
    res.sendFile(filePath);
  }

  // Скачать все фото проекта как ZIP-архив
  @Get(':id/photos-download')
  async downloadAllPhotos(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Query('albumId') albumId: string | undefined,
    @Res() res: Response,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);

    const effectiveAlbumId = albumId === 'null' ? null : albumId;
    const { buffer, filename } = await this.photosService.createPhotosArchive(id, project.name, effectiveAlbumId);

    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Content-Length': buffer.length,
    });

    res.send(buffer);
  }

  // Получить превью фото (для отображения в списке)
  @Get(':id/photos/:photoId/thumbnail')
  async getThumbnail(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Res() res: Response,
  ) {
    // Проверяем доступ к проекту
    await this.projectsService.findById(id, req.user.userId);

    const photo = await this.photosService.getPhotoById(photoId);
    
    // Если есть превью — отдаём его, иначе оригинал
    if (photo.thumbnailName) {
      const thumbnailPath = this.photosService.getThumbnailPath(photo.thumbnailName);
      if (existsSync(thumbnailPath)) {
        return res.sendFile(thumbnailPath);
      }
    }

    // Fallback на оригинал
    const filePath = this.photosService.getOriginalPath(id, photo.filename);
    if (!existsSync(filePath)) {
      throw new NotFoundException('Файл не найден');
    }

    res.sendFile(filePath);
  }

  // ============ ГЕНЕРАЦИЯ ФОТОАЛЬБОМА ============

  @Post(':id/generate-album')
  async generateAlbum(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: GenerateAlbumDto,
  ) {
    await this.projectsService.findById(id, req.user.userId);

    return this.presentationService.generatePhotoAlbum(id, dto.crewMembers, dto.albumId);
  }

  // ============ ПРОГРАММА ИЭИ ============

  // Получить данные программы ИЭИ
  @Get(':id/program-iei')
  async getProgramIei(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.get(id);
  }

  // Обновить данные программы ИЭИ (кадастр, описание ЕГРН)
  @Patch(':id/program-iei')
  async updateProgramIei(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: UpdateProgramIeiDto,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.update(id, dto);
  }

  // Загрузить обзорную схему (п.1.9.4)
  @Post(':id/program-iei/overview-image')
  @UseInterceptors(FileInterceptor('file'))
  async uploadOverviewImage(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.uploadOverviewImage(id, file);
  }

  // Удалить обзорную схему
  @Delete(':id/program-iei/overview-image')
  async deleteOverviewImage(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.deleteOverviewImage(id);
  }

  // ============ ПРОГРАММА ИГМИ ============
  // Используем тот же storage полей, что и у программы ИЭИ:
  // на странице ИГМИ по умолчанию отображаются уже заполненные значения из ИЭИ.

  @Get(':id/program-igmi')
  async getProgramIgmi(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.get(id);
  }

  @Patch(':id/program-igmi')
  async updateProgramIgmi(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: UpdateProgramIeiDto,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.update(id, dto);
  }

  @Post(':id/program-igmi/overview-image')
  @UseInterceptors(FileInterceptor('file'))
  async uploadProgramIgmiOverviewImage(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.uploadOverviewImage(id, file);
  }

  @Delete(':id/program-igmi/overview-image')
  async deleteProgramIgmiOverviewImage(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.deleteOverviewImage(id);
  }

  // ============ ПРОГРАММА ИГИ ============
  // Тот же storage полей ProgramIei + исходный Word подрядчика (igiSource*).

  @Get(':id/program-igi')
  async getProgramIgi(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.get(id);
  }

  @Patch(':id/program-igi')
  async updateProgramIgi(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: UpdateProgramIeiDto,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.update(id, dto);
  }

  @Post(':id/program-igi/source')
  @UseInterceptors(FileInterceptor('file'))
  async uploadProgramIgiSource(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.uploadIgiSource(id, file);
  }

  @Delete(':id/program-igi/source')
  async deleteProgramIgiSource(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.programIeiService.deleteIgiSource(id);
  }

  @Post(':id/generate-program-igi')
  async generateProgramIgi(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);

    if (project.parentProjectId) {
      throw new BadRequestException(
        'Программа ИГИ генерируется только для основного проекта. Для допотбора используйте программу родительского проекта.',
      );
    }

    const result = await this.wordService.generateProgramIgi({
      projectId: id,
      userId: req.user.userId,
    });

    return {
      success: true,
      fileName: result.fileName,
      downloadUrl: `/generated/${result.fileName}`,
    };
  }

  // Получить расстояние от офиса до объекта
  @Get(':id/distance')
  async getDistanceToObject(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);

    // Приоритет: пользовательский адрес из ProgramIei > адрес из ТЗ
    const programIei = await this.programIeiService.get(id);
    const effectiveAddress = programIei?.customObjectAddress?.trim() || project.objectAddress;

    // Если расстояние уже сохранено — возвращаем его
    if (project.distanceKm != null) {
      return {
        distanceKm: project.distanceKm,
        fromAddress: 'ул. Островитянова, д.6, Москва',
        toAddress: effectiveAddress,
        customObjectAddress: programIei?.customObjectAddress || null,
        isManual: true,
        yandexMapsUrl: effectiveAddress
          ? `https://yandex.ru/maps/?rtext=55.6443432,37.4906093~${encodeURIComponent(effectiveAddress)}&rtt=auto`
          : null,
      };
    }

    if (!effectiveAddress) {
      return { distanceKm: null, error: 'Адрес объекта не указан' };
    }

    const distanceKm = await this.distanceService.getDistanceToAddress(
      effectiveAddress,
      project.objectName || undefined,
    );

    return {
      distanceKm,
      fromAddress: 'ул. Островитянова, д.6, Москва',
      toAddress: effectiveAddress,
      customObjectAddress: programIei?.customObjectAddress || null,
      isManual: false,
      yandexMapsUrl: distanceKm != null 
        ? `https://yandex.ru/maps/?rtext=55.6443432,37.4906093~${encodeURIComponent(effectiveAddress)}&rtt=auto`
        : null,
    };
  }

  // Сохранить/обновить расстояние вручную
  @Patch(':id/distance')
  async updateDistance(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() dto: { distanceKm: number | null },
  ) {
    await this.projectsService.findById(id, req.user.userId);
    return this.projectsService.updateDistance(id, dto.distanceKm);
  }

  // Пересчитать расстояние через API (сбросить ручное)
  @Post(':id/distance/recalculate')
  async recalculateDistance(
    @Request() req: { user: { userId: string } },
    @Param('id') id: string,
  ) {
    const project = await this.projectsService.findById(id, req.user.userId);

    const programIei = await this.programIeiService.get(id);
    const effectiveAddress = programIei?.customObjectAddress?.trim() || project.objectAddress;

    if (!effectiveAddress) {
      return { distanceKm: null, error: 'Адрес объекта не указан' };
    }

    const distanceKm = await this.distanceService.getDistanceToAddress(
      effectiveAddress,
      project.objectName || undefined,
    );

    if (distanceKm != null) {
      await this.projectsService.updateDistance(id, distanceKm);
    }

    return {
      distanceKm,
      fromAddress: 'ул. Островитянова, д.6, Москва',
      toAddress: effectiveAddress,
      customObjectAddress: programIei?.customObjectAddress || null,
      isManual: false,
      yandexMapsUrl: distanceKm != null 
        ? `https://yandex.ru/maps/?rtext=55.6443432,37.4906093~${encodeURIComponent(effectiveAddress)}&rtt=auto`
        : null,
    };
  }
}

