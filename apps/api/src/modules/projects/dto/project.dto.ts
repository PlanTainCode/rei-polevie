import { IsString, IsNotEmpty, IsOptional, IsArray, ValidateNested, IsNumber, IsBoolean, IsObject } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateProjectDto {
  @IsString()
  @IsNotEmpty({ message: 'Название проекта обязательно' })
  name: string;
}

export class UpdateProjectAddressDto {
  @IsString()
  @IsNotEmpty({ message: 'Укажите адрес объекта' })
  objectAddress: string;
}

export class UpdateSampleDto {
  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  latitude?: string;

  @IsString()
  @IsOptional()
  longitude?: string;
}

export class UpdatePhotoDto {
  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  photoDate?: string;

  @IsString()
  @IsOptional()
  latitude?: string;

  @IsString()
  @IsOptional()
  longitude?: string;
}

export class PhotoOrderItem {
  @IsString()
  id: string;

  @IsNumber()
  sortOrder: number;
}

export class ReorderPhotosDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PhotoOrderItem)
  orders: PhotoOrderItem[];
}

export class GenerateAlbumDto {
  @IsString()
  @IsNotEmpty({ message: 'Состав ПБ обязателен' })
  crewMembers: string;

  @IsString()
  @IsOptional()
  albumId?: string;
}

export class CreatePhotoAlbumDto {
  @IsString()
  @IsNotEmpty({ message: 'Название подальбома обязательно' })
  name: string;
}

export class UpdatePhotoAlbumDto {
  @IsString()
  @IsNotEmpty({ message: 'Название подальбома обязательно' })
  name: string;
}

export class UpdatePlatformCoordinatesDto {
  @IsString()
  @IsOptional()
  latitude?: string;

  @IsString()
  @IsOptional()
  longitude?: string;
}

export class UpdateProgramIeiDto {
  @IsString()
  @IsOptional()
  cadastralNumber?: string;

  @IsString()
  @IsOptional()
  egrnDescription?: string;

  // 3.2 - координаты (ручной ввод)
  @IsString()
  @IsOptional()
  coordinatesLat?: string;

  @IsString()
  @IsOptional()
  coordinatesLon?: string;

  // 3.2 - окружение участка
  @IsString()
  @IsOptional()
  nearbySouth?: string;

  @IsString()
  @IsOptional()
  nearbyEast?: string;

  @IsString()
  @IsOptional()
  nearbyWest?: string;

  @IsString()
  @IsOptional()
  nearbyNorth?: string;

  @IsOptional()
  nearbyText?: string | null;

  // 3.2 - площадь открытого грунта (0-100%)
  @IsOptional()
  openGroundPercent?: number | null;

  // 4.2 - Пользовательский адрес объекта (для расчёта расстояния)
  @IsString()
  @IsOptional()
  customObjectAddress?: string;

  // 4.2 - Площадь радиометрии (га)
  @IsOptional()
  radiometryAreaHa?: number | null;

  // 8.2 - Обоснование границ изучаемой территории
  @IsString()
  @IsOptional()
  section82Text?: string;

  // Справка о фоновых концентрациях: заказчик предоставляет (2.1) / мы заказываем (2.3)
  @IsBoolean()
  @IsOptional()
  customerProvidesBackgroundConcentrations?: boolean;

  // 3.2 Режимный объект (фраза про допуск)
  @IsBoolean()
  @IsOptional()
  isRestrictedObject?: boolean;

  @IsObject()
  @IsOptional()
  reportIeiData?: Record<string, unknown>;
}

