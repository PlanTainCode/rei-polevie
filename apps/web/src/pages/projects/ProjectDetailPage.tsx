import { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FolderOpen,
  FileText,
  Download,
  Trash2,
  Edit3,
  Save,
  X,
  Upload,
  ChevronDown,
  ChevronRight,
  User,
  Calendar,
  Building2,
  MapPin,
  FileSpreadsheet,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Clock,
  Target,
  Loader2,
  Beaker,
  Camera,
  ArrowRight,
  Plus,
  GitBranch,
  ExternalLink,
  Send,
  FlaskConical,
  Check,
} from 'lucide-react';
import { projectsApi, type Project, type GenerateExcelResult, type ExcelGenerateMode } from '@/api/projects';
import { indicatorsApi } from '@/api/indicators';
import { MaedProtocols } from '@/pages/indicators/MaedProtocols';
import { Button, Input, Card, CardHeader, CardTitle, CardContent, Select } from '@/components/ui';

function normalizeDisplayedFilename(name: string | null): string | null {
  if (!name) return null;
  if (!/[ÐÑ]/.test(name)) return name;
  try {
    const decoded = decodeURIComponent(escape(name));
    return /[А-Яа-яЁё]/.test(decoded) ? decoded : name;
  } catch {
    return name;
  }
}

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [newTzFile, setNewTzFile] = useState<File | null>(null);
  const [newOrderFile, setNewOrderFile] = useState<File | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    services: true,
    dates: false,
  });
  const [excelResult, setExcelResult] = useState<GenerateExcelResult | null>(null);
  const [excelMode, setExcelMode] = useState<ExcelGenerateMode>('full');
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  
  // Даты документов
  const [documentDates, setDocumentDates] = useState<{
    ilcRequestDate: string;
    fmbaRequestDate: string;
    samplingDate: string;
  }>({
    ilcRequestDate: '',
    fmbaRequestDate: '',
    samplingDate: '',
  });

  const { data: project, isLoading } = useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsApi.getById(id!),
    enabled: !!id,
    refetchInterval: (query) => {
      // Автообновление пока идёт обработка
      const data = query.state.data;
      if (data && !data.processedAt && (data.tzFileUrl || data.orderFileUrl)) {
        return 3000; // каждые 3 секунды
      }
      return false;
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      if (editName && editName !== project?.name) {
        formData.append('name', editName);
      }
      if (newTzFile) {
        formData.append('tz', newTzFile);
      }
      if (newOrderFile) {
        formData.append('order', newOrderFile);
      }
      return projectsApi.update(id!, formData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      setIsEditing(false);
      setNewTzFile(null);
      setNewOrderFile(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => projectsApi.delete(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigate('/projects');
    },
  });

  const generateExcelMutation = useMutation({
    mutationFn: async () => {
      // Сначала сохраняем даты если они заполнены
      const hasAnyDate = documentDates.ilcRequestDate || documentDates.fmbaRequestDate || documentDates.samplingDate;
      if (hasAnyDate) {
        console.log('Saving dates:', documentDates);
        try {
          await projectsApi.setDocumentDates(id!, {
            ilcRequestDate: documentDates.ilcRequestDate || undefined,
            fmbaRequestDate: documentDates.fmbaRequestDate || undefined,
            samplingDate: documentDates.samplingDate || undefined,
          });
          console.log('Dates saved successfully');
        } catch (err) {
          console.error('Error saving dates:', err);
          throw err;
        }
      }
      // Затем генерируем Excel
      return projectsApi.generateExcel(id!, excelMode);
    },
    onSuccess: (result) => {
      setExcelResult(result);
      queryClient.invalidateQueries({ queryKey: ['project', id] });
    },
    onError: (error) => {
      console.error('Generate Excel error:', error);
    },
  });

  // Перегенерация из обновленного ТЗ
  const [regenerateTzFile, setRegenerateTzFile] = useState<File | null>(null);
  const regenerateTzInputRef = useRef<HTMLInputElement>(null);

  const regenerateFromTzMutation = useMutation({
    mutationFn: async () => {
      if (!regenerateTzFile) throw new Error('Файл не выбран');
      return projectsApi.regenerateFromTz(id!, regenerateTzFile);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      setRegenerateTzFile(null);
    },
  });

  // Перегенерация из нового поручения (с пересозданием проб)
  const [regenerateOrderFile, setRegenerateOrderFile] = useState<File | null>(null);
  const regenerateOrderInputRef = useRef<HTMLInputElement>(null);

  const regenerateFromOrderMutation = useMutation({
    mutationFn: async () => {
      if (!regenerateOrderFile) throw new Error('Файл не выбран');
      return projectsApi.regenerateFromOrder(id!, regenerateOrderFile);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      queryClient.invalidateQueries({ queryKey: ['project-samples', id] });
      queryClient.invalidateQueries({ queryKey: ['project-platforms', id] });
      setRegenerateOrderFile(null);
    },
  });

  // Создание допотбора
  const [showCreateChildModal, setShowCreateChildModal] = useState(false);
  const [childProjectName, setChildProjectName] = useState('');
  const [childOrderFile, setChildOrderFile] = useState<File | null>(null);
  const childOrderInputRef = useRef<HTMLInputElement>(null);

  // Загрузка протокола показателей
  const [indicatorFile, setIndicatorFile] = useState<File | null>(null);
  const indicatorFileRef = useRef<HTMLInputElement>(null);
  const [indicatorDragActive, setIndicatorDragActive] = useState(false);

  const createIndicatorMutation = useMutation({
    mutationFn: async () => {
      if (!indicatorFile) throw new Error('Файл не выбран');
      return indicatorsApi.create(id!, indicatorFile);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      setIndicatorFile(null);
      navigate(`/projects/${id}/indicators`);
    },
  });

  // Инлайн-редактирование quantity услуги (радиометрия)
  const [editingServiceRow, setEditingServiceRow] = useState<number | null>(null);
  const [editingServiceValue, setEditingServiceValue] = useState('');

  const updateServiceMutation = useMutation({
    mutationFn: ({ row, quantity }: { row: number; quantity: number }) =>
      projectsApi.updateServiceQuantity(id!, row, quantity),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      setEditingServiceRow(null);
    },
  });

  const createChildMutation = useMutation({
    mutationFn: async () => {
      if (!childOrderFile || !childProjectName) throw new Error('Заполните все поля');
      return projectsApi.createChildProject(id!, childProjectName, childOrderFile);
    },
    onSuccess: (newProject) => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      setShowCreateChildModal(false);
      setChildProjectName('');
      setChildOrderFile(null);
      navigate(`/projects/${newProject.id}`);
    },
  });

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const startEditing = () => {
    setEditName(project?.name || '');
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setEditName('');
    setNewTzFile(null);
    setNewOrderFile(null);
  };

  useEffect(() => {
    const onScroll = () => setIsHeaderScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-[var(--text-secondary)]">Объект не найден</p>
      </div>
    );
  }

  const isProcessing = !project.processedAt && (project.tzFileUrl || project.orderFileUrl);
  const services = project.services || [];
  const isChildProject = !!project.parentProjectId;
  const hasChildren = project.childProjects && project.childProjects.length > 0;

  return (
    <div className="w-full animate-fade-in page-content">
      {/* Индикатор допотбора (если это дочерний проект) */}
      {isChildProject && project.parentProject && (
        <div className="mb-4 p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg flex items-center gap-3">
          <GitBranch className="w-5 h-5 text-purple-400" />
          <div className="flex-1">
            <span className="text-sm text-purple-400">Допотбор от объекта:</span>{' '}
            <Link
              to={`/projects/${project.parentProject.id}`}
              className="text-sm font-medium text-purple-400 hover:underline"
            >
              {project.parentProject.name}
            </Link>
          </div>
          <Link
            to={`/projects/${project.parentProject.id}`}
            className="text-purple-400 hover:text-purple-300"
          >
            <ExternalLink className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Заголовок */}
      <div className={`sticky top-0 z-30 rounded-xl py-4 mb-6 transition-all ${isHeaderScrolled ? 'bg-[var(--bg-tertiary)] px-4' : 'bg-[var(--bg-primary)]'}`}>
        <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-primary-500/20 flex items-center justify-center">
            <FolderOpen className="w-7 h-7 text-primary-400" />
          </div>
          <div>
            {isEditing ? (
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="text-xl font-bold"
              />
            ) : (
              <h1 className="text-2xl font-bold">{project.name}</h1>
            )}
            <div className="flex items-center gap-4 mt-1 text-sm text-[var(--text-secondary)]">
              {project.createdBy && (
              <span className="flex items-center gap-1">
                <User className="w-4 h-4" />
                {project.createdBy.firstName} {project.createdBy.lastName}
              </span>
              )}
              <span className="flex items-center gap-1">
                <Calendar className="w-4 h-4" />
                {new Date(project.createdAt).toLocaleDateString('ru')}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <Button variant="ghost" onClick={cancelEditing}>
                <X className="w-4 h-4" />
                Отмена
              </Button>
              <Button
                onClick={() => updateMutation.mutate()}
                isLoading={updateMutation.isPending}
              >
                <Save className="w-4 h-4" />
                Сохранить
              </Button>
            </>
          ) : (
            <>
              {project.canEdit && (
                <Button variant="secondary" onClick={startEditing}>
                  <Edit3 className="w-4 h-4" />
                  Редактировать
                </Button>
              )}
              {project.canDelete && (
                <Button
                  variant="danger"
                  onClick={() => {
                    if (confirm('Удалить этот объект?')) {
                      deleteMutation.mutate();
                    }
                  }}
                  isLoading={deleteMutation.isPending}
                >
                  <Trash2 className="w-4 h-4" />
                  Удалить
                </Button>
              )}
            </>
          )}
        </div>
        </div>
      </div>

      {/* Статус обработки */}
      {isProcessing && (
        <div className="mb-6 p-4 bg-blue-500/10 border border-blue-500/20 rounded-lg flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
          <div>
            <p className="font-medium text-blue-400">Обработка документов...</p>
            <p className="text-sm text-[var(--text-secondary)]">
              AI анализирует загруженные файлы. Это может занять до 30 секунд.
            </p>
          </div>
        </div>
      )}

      {/* Файлы */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Документы</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* ТЗ — не показываем для допотборов (наследуется от родителя) */}
          {!isChildProject && (
            <FileItem
              label="Техническое задание"
              fileName={project.tzFileName}
              onDownload={() =>
                projectsApi.downloadFile(project.id, 'tz', project.tzFileName)
              }
              isEditing={isEditing}
              newFile={newTzFile}
              onFileSelect={(file) => setNewTzFile(file)}
              onClearFile={() => setNewTzFile(null)}
            />
          )}
          <FileItem
            label="Поручение"
            fileName={project.orderFileName}
            onDownload={() =>
              projectsApi.downloadFile(project.id, 'order', project.orderFileName)
            }
            isEditing={isEditing}
            newFile={newOrderFile}
            onFileSelect={(file) => setNewOrderFile(file)}
            onClearFile={() => setNewOrderFile(null)}
          />

          {/* Перезагрузка документов — скрыто под кнопкой */}
          {project.processedAt && project.canEdit && (
            <div className="mt-4 pt-4 border-t border-[var(--border-primary)]">
              <button
                className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                onClick={() => toggleSection('regenerate')}
              >
                {expandedSections.regenerate ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
                <RefreshCw className="w-4 h-4" />
                Перезагрузить документы
              </button>

              {expandedSections.regenerate && (
                <div className="mt-3 space-y-3">
                  {/* Обновить из ТЗ */}
                  {!isChildProject && (
                    <div className="flex items-start gap-3 p-4 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                      <RefreshCw className="w-5 h-5 text-amber-400 mt-0.5 flex-shrink-0" />
                      <div className="flex-1">
                        <p className="font-medium text-amber-400">Обновить данные из ТЗ</p>
                        <p className="text-sm text-[var(--text-secondary)] mt-1">
                          Загрузите обновленное ТЗ для перегенерации данных объекта. Пробы останутся без изменений.
                        </p>
                        <div className="flex items-center gap-2 mt-3">
                          <input
                            ref={regenerateTzInputRef}
                            type="file"
                            accept=".doc,.docx"
                            onChange={(e) => setRegenerateTzFile(e.target.files?.[0] || null)}
                            className="hidden"
                          />
                          {regenerateTzFile ? (
                            <>
                              <span className="text-sm text-primary-400 flex-1 truncate">
                                {regenerateTzFile.name}
                              </span>
                              <Button size="sm" variant="ghost" onClick={() => setRegenerateTzFile(null)}>
                                <X className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => regenerateFromTzMutation.mutate()}
                                isLoading={regenerateFromTzMutation.isPending}
                              >
                                <RefreshCw className="w-4 h-4" />
                                Применить
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => regenerateTzInputRef.current?.click()}
                            >
                              <Upload className="w-4 h-4" />
                              Выбрать файл ТЗ
                            </Button>
                          )}
                        </div>
                        {regenerateFromTzMutation.isError && (
                          <p className="text-sm text-red-400 mt-2">Ошибка при обновлении. Попробуйте снова.</p>
                        )}
                        {regenerateFromTzMutation.isSuccess && (
                          <p className="text-sm text-primary-400 mt-2">Данные успешно обновлены!</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Обновить из поручения */}
                  <div className="flex items-start gap-3 p-4 bg-red-500/10 border border-red-500/20 rounded-lg">
                    <RefreshCw className="w-5 h-5 text-red-400 mt-0.5 flex-shrink-0" />
                    <div className="flex-1">
                      <p className="font-medium text-red-400">Обновить из поручения</p>
                      <p className="text-sm text-[var(--text-secondary)] mt-1">
                        Загрузите новое поручение — пробы, площадки и услуги будут пересозданы. Старые пробы будут удалены.
                      </p>
                      <div className="flex items-center gap-2 mt-3">
                        <input
                          ref={regenerateOrderInputRef}
                          type="file"
                          accept=".doc,.docx"
                          onChange={(e) => setRegenerateOrderFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                        {regenerateOrderFile ? (
                          <>
                            <span className="text-sm text-primary-400 flex-1 truncate">
                              {regenerateOrderFile.name}
                            </span>
                            <Button size="sm" variant="ghost" onClick={() => setRegenerateOrderFile(null)}>
                              <X className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                if (confirm('Старые пробы и площадки будут удалены и пересозданы из нового поручения. Продолжить?')) {
                                  regenerateFromOrderMutation.mutate();
                                }
                              }}
                              isLoading={regenerateFromOrderMutation.isPending}
                            >
                              <RefreshCw className="w-4 h-4" />
                              Применить
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => regenerateOrderInputRef.current?.click()}
                          >
                            <Upload className="w-4 h-4" />
                            Выбрать поручение
                          </Button>
                        )}
                      </div>
                      {regenerateFromOrderMutation.isError && (
                        <p className="text-sm text-red-400 mt-2">Ошибка при обновлении. Попробуйте снова.</p>
                      )}
                      {regenerateFromOrderMutation.isSuccess && (
                        <p className="text-sm text-primary-400 mt-2">Поручение обновлено, пробы пересозданы!</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Извлечённые данные */}
      {(project.processedAt || project.canEdit || project.objectAddress) && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Данные объекта</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              {project.objectName && (
                <DataField icon={FolderOpen} label="Название объекта" value={project.objectName} />
              )}
              <ProjectAddressField key={project.id} project={project} />
              {project.objectPurpose && (
                <DataField icon={Target} label="Назначение" value={project.objectPurpose} />
              )}
              {project.documentNumber && (
                <DataField icon={FileText} label="Номер документа" value={project.documentNumber} />
              )}
              {project.clientName && (
                <DataField icon={Building2} label="Заказчик" value={project.clientName} />
              )}
              {project.processedAt && (
                <DataField
                  icon={Clock}
                  label="Обработано"
                  value={new Date(project.processedAt).toLocaleString('ru')}
                />
              )}
            </div>

            {/* Услуги */}
            {services.length > 0 && (
              <div className="mt-6">
                <button
                  className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-3"
                  onClick={() => toggleSection('services')}
                >
                  {expandedSections.services ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                  Найденные услуги ({services.length})
                </button>

                {expandedSections.services && (
                  <div className="space-y-2">
                    {services.map((service, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-3 bg-[var(--bg-tertiary)] rounded-lg text-sm"
                      >
                        <div className="flex-1">
                          <p className="font-medium">{service.name}</p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {[service.category, service.unit].filter(Boolean).join(' • ')}
                          </p>
                        </div>
                        <div className="text-right">
                          {service.row === 16 && editingServiceRow === 16 ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editingServiceValue}
                                onChange={(e) => setEditingServiceValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    const val = parseFloat(editingServiceValue);
                                    if (!isNaN(val) && val >= 0) updateServiceMutation.mutate({ row: 16, quantity: val });
                                  }
                                  if (e.key === 'Escape') setEditingServiceRow(null);
                                }}
                                autoFocus
                                className="w-20 px-2 py-1 text-sm font-mono text-right rounded border border-primary-500/50 bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-primary-500"
                              />
                              <button
                                onClick={() => {
                                  const val = parseFloat(editingServiceValue);
                                  if (!isNaN(val) && val >= 0) updateServiceMutation.mutate({ row: 16, quantity: val });
                                }}
                                className="p-1 text-primary-400 hover:text-primary-300"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setEditingServiceRow(null)}
                                className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : service.row === 16 && project.canEdit ? (
                            <button
                              onClick={() => {
                                setEditingServiceRow(16);
                                setEditingServiceValue(String(service.quantity));
                              }}
                              className="font-mono font-medium text-primary-400 hover:text-primary-300 cursor-pointer hover:underline transition-colors"
                              title="Нажмите для редактирования"
                            >
                              {service.quantity}
                            </button>
                          ) : (
                            <p className="font-mono font-medium text-primary-400">
                              {service.quantity}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Запросы справок — ссылка на отдельную страницу (только для корневых проектов) */}
      {!isChildProject && project.processedAt && (
        <Card className="mb-6">
          <CardContent className="py-4">
            <Link
              to={`/projects/${id}/inquiry-requests`}
              className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-teal-500/20 flex items-center justify-center">
                  <Send className="w-5 h-5 text-teal-400" />
                </div>
                <div>
                  <p className="font-medium">Запросы справок</p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Генерация запросов в ведомства
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-teal-400 transition-colors" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Пробы — ссылка на отдельную страницу */}
      {project.processedAt && (
        <Card className="mb-6">
          <CardContent className="py-4">
            <Link
              to={`/projects/${id}/samples`}
              className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary-500/20 flex items-center justify-center">
                  <Beaker className="w-5 h-5 text-primary-400" />
                </div>
                <div>
                  <p className="font-medium">Пробы</p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Просмотр и редактирование проб
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-primary-400 transition-colors" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Фотоматериалы — ссылка на отдельную страницу */}
      <Card className="mb-6">
        <CardContent className="py-4">
          <Link
            to={`/projects/${id}/photos`}
            className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
                <Camera className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <p className="font-medium">Фотоматериалы</p>
                <p className="text-sm text-[var(--text-secondary)]">
                  Фотографии с выезда
                </p>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-amber-400 transition-colors" />
          </Link>
        </CardContent>
      </Card>

      {/* Программа ИЭИ — ссылка на отдельную страницу (только для корневых проектов) */}
      {!isChildProject && (
        <Card className="mb-6">
          <CardContent className="py-4">
            <Link
              to={`/projects/${id}/program-iei`}
              className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-purple-400" />
                </div>
                <div>
                  <p className="font-medium flex items-center gap-2">
                    Программа ИЭИ
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-amber-500/20 text-amber-400 rounded">
                      beta
                    </span>
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Программа инженерно-экологических изысканий
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-purple-400 transition-colors" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Отчёт ИЭИ — отдельная страница (только для корневых проектов) */}
      {!isChildProject && (
        <Card className="mb-6">
          <CardContent className="py-4">
            <Link
              to={`/projects/${id}/report-iei`}
              className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-rose-500/20 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-rose-400" />
                </div>
                <div>
                  <p className="font-medium flex items-center gap-2">
                    Отчёт ИЭИ
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-amber-500/20 text-amber-400 rounded">
                      beta
                    </span>
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Технический отчёт по результатам инженерно-экологических изысканий
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-rose-400 transition-colors" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Программа ИГМИ — отдельная страница (только для корневых проектов) */}
      {!isChildProject && (
        <Card className="mb-6">
          <CardContent className="py-4">
            <Link
              to={`/projects/${id}/program-igmi`}
              className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-cyan-500/20 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-cyan-400" />
                </div>
                <div>
                  <p className="font-medium flex items-center gap-2">
                    Программа ИГМИ
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-amber-500/20 text-amber-400 rounded">
                      beta
                    </span>
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Программа инженерно-гидрометеорологических изысканий
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-cyan-400 transition-colors" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Программа ИГИ — адаптация файла подрядчика (только для корневых проектов) */}
      {!isChildProject && (
        <Card className="mb-6">
          <CardContent className="py-4">
            <Link
              to={`/projects/${id}/program-igi`}
              className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <p className="font-medium flex items-center gap-2">
                    Программа ИГИ
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-amber-500/20 text-amber-400 rounded">
                      beta
                    </span>
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Программа инженерно-геологических изысканий
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-emerald-400 transition-colors" />
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Генерация Excel */}
      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-primary-400" />
            <CardTitle>Генерация документов</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {!project.processedAt ? (
            <p className="text-[var(--text-secondary)] text-center py-4">
              {isProcessing
                ? 'Дождитесь завершения обработки документов'
                : 'Загрузите ТЗ или поручение для генерации документов'}
            </p>
          ) : (
            <div className="space-y-4">
              {/* Настройка дат */}
              <div className="border border-[var(--border-primary)] rounded-lg overflow-hidden">
                <button
                  onClick={() => toggleSection('dates')}
                  className="w-full flex items-center justify-between p-3 bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary-400" />
                    <span className="font-medium">Даты документов</span>
                    {(documentDates.ilcRequestDate || documentDates.fmbaRequestDate || documentDates.samplingDate) && (
                      <span className="text-xs text-primary-400 bg-primary-500/20 px-2 py-0.5 rounded">
                        настроено
                      </span>
                    )}
                  </div>
                  {expandedSections.dates ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </button>
                
                {expandedSections.dates && (
                  <div className="p-4 space-y-3 bg-[var(--bg-primary)]">
                    <p className="text-xs text-[var(--text-secondary)]">
                      Если не заполнено — используется завтрашняя дата. Если заполнена одна — применяется везде.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-[var(--text-secondary)] mb-1">
                          Дата заявки ИЛЦ
                        </label>
                        <input
                          type="date"
                          value={documentDates.ilcRequestDate}
                          onChange={(e) => setDocumentDates(prev => ({ ...prev, ilcRequestDate: e.target.value }))}
                          className="w-full px-3 py-1.5 text-sm rounded-md border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--text-secondary)] mb-1">
                          Дата заявки ФМБА
                        </label>
                        <input
                          type="date"
                          value={documentDates.fmbaRequestDate}
                          onChange={(e) => setDocumentDates(prev => ({ ...prev, fmbaRequestDate: e.target.value }))}
                          className="w-full px-3 py-1.5 text-sm rounded-md border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--text-secondary)] mb-1">
                          Дата отбора проб
                        </label>
                        <input
                          type="date"
                          value={documentDates.samplingDate}
                          onChange={(e) => setDocumentDates(prev => ({ ...prev, samplingDate: e.target.value }))}
                          className="w-full px-3 py-1.5 text-sm rounded-md border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Кнопка генерации */}
              <div className="p-4 bg-[var(--bg-tertiary)] rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">Задание ПБ</p>
                    <p className="text-sm text-[var(--text-secondary)]">
                      {project.generatedAt
                        ? `Последняя генерация: ${new Date(project.generatedAt).toLocaleString('ru')}`
                        : 'Ещё не генерировалась'}
                    </p>
                  </div>
                  {project.generatedFileName && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => projectsApi.downloadExcel(id!, project.generatedFileName!)}
                    >
                      <Download className="w-4 h-4" />
                      Скачать
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    className="flex-1 h-9 text-sm"
                    value={excelMode}
                    onChange={(e) => setExcelMode(e.target.value as ExcelGenerateMode)}
                    options={[
                      { value: 'full', label: 'Полное задание' },
                      { value: 'acts', label: 'Только акты' },
                      { value: 'requests', label: 'Только заявки (ИЛЦ + ФМБА)' },
                      { value: 'tags', label: 'Только бирки (БОП)' },
                      { value: 'field-tables', label: 'Только таблички в поле' },
                    ]}
                  />
                  <Button
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => generateExcelMutation.mutate()}
                    isLoading={generateExcelMutation.isPending}
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    {project.generatedFileName ? 'Перегенерировать' : 'Сгенерировать'}
                  </Button>
                </div>
              </div>

              {/* Результат генерации */}
              {generateExcelMutation.isError && (
                <div className="flex items-center gap-3 p-4 bg-red-500/10 rounded-lg text-red-400">
                  <AlertCircle className="w-5 h-5 flex-shrink-0" />
                  <p>Ошибка генерации. Попробуйте снова.</p>
                </div>
              )}

              {excelResult && (
                <div className="flex items-center gap-3 p-4 bg-primary-500/10 rounded-lg">
                  <CheckCircle className="w-5 h-5 text-primary-400 flex-shrink-0" />
                  <div className="flex-1">
                    <p className="font-medium text-primary-400">Задание сгенерировано</p>
                    <p className="text-sm text-[var(--text-secondary)]">
                      {excelResult.fileName}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => projectsApi.downloadExcel(id!, excelResult.fileName)}
                  >
                    <Download className="w-4 h-4" />
                    Скачать
                  </Button>
                </div>
              )}

            </div>
          )}
        </CardContent>
      </Card>

      {/* Допотборы — только для корневых проектов (не для дочерних) */}
      {!isChildProject && project.processedAt && (
        <Card className="mb-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-purple-400" />
              <CardTitle>Допотборы</CardTitle>
              {hasChildren && (
                <span className="text-xs text-purple-400 bg-purple-500/20 px-2 py-0.5 rounded">
                  {project.childProjects!.length}
                </span>
              )}
            </div>
            {project.canEdit && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setShowCreateChildModal(true)}
              >
                <Plus className="w-4 h-4" />
                Создать допотбор
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {hasChildren ? (
              <div className="space-y-2">
                {project.childProjects!.map((child) => (
                  <Link
                    key={child.id}
                    to={`/projects/${child.id}`}
                    className="flex items-center justify-between p-3 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <GitBranch className="w-4 h-4 text-purple-400" />
                      <span className="font-medium">{child.name}</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-purple-400 transition-colors" />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--text-secondary)] text-center py-4">
                Допотборов пока нет. Создайте допотбор для дополнительного отбора проб.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Показатели — после допотборов */}
      <MaedProtocols key={project.id} projectId={project.id} canEdit={!!project.canEdit} />

      {project.processedAt && (
        <Card className="mb-6">
          {project.indicator ? (
            <CardContent className="py-4">
              <Link
                to={`/projects/${id}/indicators`}
                className="flex items-center justify-between p-4 bg-[var(--bg-tertiary)] rounded-lg hover:bg-[var(--bg-secondary)] transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                    <FlaskConical className="w-5 h-5 text-emerald-400" />
                  </div>
                  <div>
                    <p className="font-medium flex items-center gap-2">
                      Показатели
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-amber-500/20 text-amber-400 rounded">
                        beta
                      </span>
                    </p>
                    <p className="text-sm text-[var(--text-secondary)]">
                      {project.indicator.protocolNumber
                        ? `Протокол ${project.indicator.protocolNumber}`
                        : 'Лабораторные показатели'}
                      {project.indicator.sampleCount
                        ? ` • ${project.indicator.sampleCount} проб`
                        : ''}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-[var(--text-secondary)] group-hover:text-emerald-400 transition-colors" />
              </Link>
            </CardContent>
          ) : (
            <>
              <CardHeader className="flex flex-row items-center gap-2">
                <FlaskConical className="w-5 h-5 text-emerald-400" />
                <CardTitle>Показатели</CardTitle>
                <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-amber-500/20 text-amber-400 rounded">
                  beta
                </span>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-[var(--text-secondary)] mb-4">
                  Загрузите протокол лабораторных исследований (химия + ЕРН) для просмотра показателей
                </p>
                <input
                  ref={indicatorFileRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) { setIndicatorFile(f); }
                  }}
                  className="hidden"
                />
                <div
                  className={`relative border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                    indicatorDragActive
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-[var(--border-primary)] hover:border-emerald-500/50'
                  }`}
                  onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIndicatorDragActive(true); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIndicatorDragActive(false); }}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIndicatorDragActive(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f && (f.name.endsWith('.xlsx') || f.name.endsWith('.xls'))) {
                      setIndicatorFile(f);
                    }
                  }}
                >
                  {indicatorFile ? (
                    <div className="flex items-center justify-center gap-3">
                      <FileSpreadsheet className="w-6 h-6 text-emerald-400" />
                      <span className="text-sm font-medium truncate">{indicatorFile.name}</span>
                      <Button size="sm" variant="ghost" onClick={() => setIndicatorFile(null)}>
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-8 h-8 mx-auto text-[var(--text-secondary)] mb-2" />
                      <p className="text-sm text-[var(--text-secondary)]">
                        Перетащите файл или{' '}
                        <button
                          type="button"
                          className="text-emerald-400 hover:text-emerald-300"
                          onClick={() => indicatorFileRef.current?.click()}
                        >
                          выберите
                        </button>
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        Excel (.xlsx, .xls)
                      </p>
                    </>
                  )}
                </div>
                {indicatorFile && (
                  <div className="flex justify-end mt-3">
                    <Button
                      size="sm"
                      onClick={() => createIndicatorMutation.mutate()}
                      isLoading={createIndicatorMutation.isPending}
                    >
                      <FlaskConical className="w-4 h-4" />
                      Загрузить показатели
                    </Button>
                  </div>
                )}
                {createIndicatorMutation.isError && (
                  <p className="text-sm text-red-400 mt-2">
                    Ошибка загрузки протокола. Проверьте файл и попробуйте снова.
                  </p>
                )}
              </CardContent>
            </>
          )}
        </Card>
      )}

      {/* Модальное окно создания допотбора */}
      {showCreateChildModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-[var(--bg-secondary)] rounded-xl p-6 w-full max-w-md mx-4 shadow-xl">
            <h3 className="text-lg font-bold mb-4">Создать допотбор</h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-[var(--text-secondary)] mb-1">
                  Название проекта
                </label>
                <Input
                  value={childProjectName}
                  onChange={(e) => setChildProjectName(e.target.value)}
                  placeholder={`${project.name} (допотбор)`}
                />
              </div>

              <div>
                <label className="block text-sm text-[var(--text-secondary)] mb-1">
                  Поручение (Word)
                </label>
                <input
                  ref={childOrderInputRef}
                  type="file"
                  accept=".doc,.docx"
                  onChange={(e) => setChildOrderFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
                {childOrderFile ? (
                  <div className="flex items-center gap-2 p-3 bg-[var(--bg-tertiary)] rounded-lg">
                    <FileText className="w-4 h-4 text-primary-400" />
                    <span className="text-sm flex-1 truncate">{childOrderFile.name}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setChildOrderFile(null)}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => childOrderInputRef.current?.click()}
                  >
                    <Upload className="w-4 h-4" />
                    Выбрать файл
                  </Button>
                )}
              </div>

              {createChildMutation.isError && (
                <p className="text-sm text-red-400">
                  Ошибка при создании допотбора. Проверьте данные и попробуйте снова.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 mt-6">
              <Button
                variant="ghost"
                onClick={() => {
                  setShowCreateChildModal(false);
                  setChildProjectName('');
                  setChildOrderFile(null);
                }}
              >
                Отмена
              </Button>
              <Button
                onClick={() => createChildMutation.mutate()}
                isLoading={createChildMutation.isPending}
                disabled={!childProjectName || !childOrderFile}
              >
                <Plus className="w-4 h-4" />
                Создать
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function FileItem({
  label,
  fileName,
  onDownload,
  isEditing,
  newFile,
  onFileSelect,
  onClearFile,
}: {
  label: string;
  fileName: string | null;
  onDownload: () => void;
  isEditing: boolean;
  newFile: File | null;
  onFileSelect: (file: File) => void;
  onClearFile: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelect(file);
    }
  };

  return (
    <div className="flex items-center justify-between p-3 bg-[var(--bg-tertiary)] rounded-lg">
      <div className="flex items-center gap-3">
        <FileText className="w-5 h-5 text-primary-400" />
        <div>
          <p className="text-sm font-medium">{label}</p>
          <p className="text-xs text-[var(--text-secondary)]">
            {newFile ? (
              <span className="text-primary-400">{newFile.name} (новый)</span>
            ) : fileName ? (
              normalizeDisplayedFilename(fileName)
            ) : (
              'Не загружен'
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isEditing ? (
          <>
            <input
              ref={inputRef}
              type="file"
              accept=".doc,.docx"
              onChange={handleFileChange}
              className="hidden"
            />
            {newFile && (
              <Button size="sm" variant="ghost" onClick={onClearFile}>
                <X className="w-4 h-4" />
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="w-4 h-4" />
              {fileName || newFile ? 'Заменить' : 'Загрузить'}
            </Button>
          </>
        ) : (
          fileName && (
            <Button size="sm" variant="secondary" onClick={onDownload}>
              <Download className="w-4 h-4" />
              Скачать
            </Button>
          )
        )}
      </div>
    </div>
  );
}

function ProjectAddressField({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const { id, objectAddress, canEdit } = project;
  const save = useMutation({
    mutationFn: (address: string) => projectsApi.updateAddress(id, address),
    onSuccess: (updated) => {
      queryClient.setQueryData<Project>(['project', id], current => current && { ...current, ...updated });
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: ['project'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['inquiry-available', id] });
      queryClient.invalidateQueries({ queryKey: ['inquiry-request', id] });
    },
  });

  if (canEdit && draft !== null) {
    return (
      <form
        className="space-y-2 rounded-lg bg-[var(--bg-tertiary)] p-3 md:col-span-2"
        onSubmit={event => {
          event.preventDefault();
          if (draft.trim() && !save.isPending) save.mutate(draft.trim());
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && !save.isPending) setDraft(null);
        }}
      >
        <label htmlFor="project-address" className="block text-sm font-medium">Адрес</label>
        <textarea
          id="project-address"
          rows={2}
          autoFocus
          required
          disabled={save.isPending}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          placeholder="Введите адрес объекта"
          className="block w-full resize-y rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
        />
        <p className="text-xs text-[var(--text-secondary)]">
          Адрес сохранится при обновлении ТЗ. Чтобы он попал в готовые документы, сформируйте их заново.
          При смене региона нужно будет заново выбрать справки.
        </p>
        {save.isError && <p role="alert" className="text-sm text-red-400">Не удалось сохранить адрес. Попробуйте ещё раз.</p>}
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" isLoading={save.isPending} disabled={!draft.trim()}>Сохранить</Button>
          <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={() => setDraft(null)}>
            Отмена
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-start gap-3 rounded-lg bg-[var(--bg-tertiary)] p-3">
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-400" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-[var(--text-secondary)]">Адрес</p>
        <p className="break-words text-sm font-medium">{objectAddress || 'Не указан'}</p>
      </div>
      {canEdit && (
        <Button
          variant="ghost" size="sm" aria-label="Изменить адрес" title="Изменить адрес"
          onClick={() => { save.reset(); setDraft(objectAddress || ''); }}
        >
          <Edit3 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function DataField({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 p-3 bg-[var(--bg-tertiary)] rounded-lg">
      <Icon className="w-4 h-4 text-primary-400 mt-0.5 flex-shrink-0" />
      <div className="min-w-0">
        <p className="text-xs text-[var(--text-secondary)]">{label}</p>
        <p className="text-sm font-medium break-words">{value}</p>
      </div>
    </div>
  );
}

