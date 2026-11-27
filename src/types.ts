export type UserRole = 'admin' | 'tecnico' | 'leitor';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export type ServiceStatus =
  | 'Não iniciado'
  | 'Em levantamento'
  | 'Em execução'
  | 'Concluído'
  | 'Com pendências';

export type IntegrationStatus =
  | 'Não iniciada'
  | 'Em configuração'
  | 'Em testes'
  | 'Integrada ao CIADE'
  | 'Com pendências';

export interface School {
  id: string;
  name: string;
  address: string;
  region: string;
  unitManager: string;
  startDate: string;
  endDate: string;
  technicalLead: string;
  existingCameras: number;
  integratedCameras: number;
  equipmentCount: number;
  serviceStatus: ServiceStatus;
  integrationStatus: IntegrationStatus;
  observations: string;
  createdAt: string;
  updatedAt: string;
}

export interface TechnicalRecord {
  id: string;
  schoolId: string;
  activityKey: string;
  title: string;
  confirmed: boolean;
  description: string;
  observations: string;
  technicalLead: string;
  photoIds: string[];
  attachmentIds: string[];
  updatedAt: string;
}

export interface PhotoCategory {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface PhotoItem {
  id: string;
  schoolId: string | null;
  reportId: string | null;
  category: string;
  title: string;
  caption: string;
  technicalDescription: string;
  capturedDate: string;
  location: string;
  mimeType: string;
  width: number;
  height: number;
  fileSize: number;
  createdAt: string;
}

export type AttachmentCategory =
  | 'PDF'
  | 'Documento Técnico'
  | 'Planilha'
  | 'Diagrama'
  | 'Fotografia'
  | 'Outro';

export interface AttachmentItem {
  id: string;
  schoolId: string | null;
  reportId: string | null;
  name: string;
  category: AttachmentCategory;
  description: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
}

export type DiagramNodeKind =
  | 'camera'
  | 'network'
  | 'switch'
  | 'server'
  | 'ciade'
  | 'school'
  | 'textbox'
  | 'image';

export interface DiagramNode {
  id: string;
  kind: DiagramNodeKind;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor: string;
  borderColor: string;
  textColor: string;
  photoId?: string;
}

export interface DiagramEdge {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
  color: string;
  style: 'solid' | 'dashed';
  arrowEnd: boolean;
}

export interface DiagramItem {
  id: string;
  schoolId: string | null;
  title: string;
  description: string;
  category: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  createdAt: string;
  updatedAt: string;
}

export interface CiadeIntegrationRecord {
  id: string;
  title: string;
  objective: string;
  projectDescription: string;
  participatingSchoolIds: string[];
  infrastructureUsed: string;
  communicationArchitecture: string;
  equipmentInvolved: string;
  camerasAvailableCount: number;
  connectivityInfo: string;
  integrationProcedures: string;
  testsPerformed: string;
  resultsObtained: string;
  photoIds: string[];
  technicalObservations: string;
  pendingIssues: string;
  finalConsiderations: string;
  architectureConfirmed: boolean;
  diagramId: string | null;
  updatedAt: string;
}

export type ReportType = 'individual' | 'consolidado' | 'projeto';
export type ReportStatus = 'Em elaboração' | 'Em revisão' | 'Concluído';

export interface ReportCoverConfig {
  reportTitle: string;
  projectName: string;
  subtitle: string;
  schoolName?: string;
  integrationStatus?: string;
  region: string;
  executionPeriod: string;
  responsibleBody: string;
  technicalLead: string;
  emissionDate: string;
  coverTemplate: 'executivo' | 'minimalista' | 'estruturado';
}

export interface ReportFormattingConfig {
  headerText: string;
  footerText: string;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  lineSpacing: number;
  fontSizePt: number;
  primaryColor: string;
  secondaryColor: string;
  pageFormat: 'a4' | 'letter';
  pageOrientation: 'portrait' | 'landscape';
}

export interface ReportPhotoEntry {
  photoId: string;
  caption: string;
}

export interface ReportSection {
  id: string;
  title: string;
  contentHtml: string;
  pageBreakBefore: boolean;
  layoutType: 'text' | 'photo_grid' | 'diagram';
  photoLayout?: '1' | '2' | '3' | '4' | 'custom';
  customGridCols?: number;
  photoEntries?: ReportPhotoEntry[];
  diagramId?: string | null;
}

export interface Report {
  id: string;
  title: string;
  type: ReportType;
  status: ReportStatus;
  schoolIds: string[];
  cover: ReportCoverConfig;
  formatting: ReportFormattingConfig;
  sections: ReportSection[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ReportVersion {
  id: string;
  reportId: string;
  versionNumber: number;
  summary: string;
  createdAt: string;
  createdBy: string;
}

export interface AppSettings {
  reportName: string;
  projectTitle: string;
  subtitle: string;
  responsibleBody: string;
  defaultTechnicalLead: string;
  executionPeriod: string;
  defaultRegion: string;
  primaryColor: string;
  secondaryColor: string;
  headerText: string;
  footerText: string;
  coverTemplate: 'executivo' | 'minimalista' | 'estruturado';
  photoGridTemplate: '1' | '2' | '3' | '4';
  pageFormat: 'a4' | 'letter';
  pageOrientation: 'portrait' | 'landscape';
}

export interface DashboardMetrics {
  totalSchools: number;
  documentedSchools: number;
  totalReports: number;
  draftReports: number;
  completedReports: number;
  totalPhotos: number;
  totalCamerasRegistered: number;
  totalCamerasIntegrated: number;
  documentedIntegrations: number;
}

export type AppModule =
  | 'dashboard'
  | 'reports'
  | 'schools'
  | 'editor'
  | 'technical'
  | 'gallery'
  | 'ciade'
  | 'diagrams'
  | 'attachments'
  | 'pdf'
  | 'settings';
