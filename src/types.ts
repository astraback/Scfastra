export interface Batch {
  id: string;
  title: string;
  thumbnail: string;
  category: string;
  playable?: boolean;
}

export interface CourseInfo {
  id: string;
  name: string;
  examName: string;
  description: string;
  features: string[];
  thumbnail: string;
  teacherName: string;
  teacherImage: string;
  startDate: string;
  endDate: string;
  validity: string;
  videoCount: number;
  pdfCount: number;
  liveClassCount: number;
  testCount: number;
  price: string;
  mrp: string;
}

export type MaterialType = 'FOLDER' | 'VIDEO' | 'PDF' | 'IMAGE' | string;

export interface FolderItem {
  id: string;
  parentId: string;
  courseId: string;
  title: string;
  description: string;
  materialType: MaterialType;
  thumbnail: string;
  videosCount: number;
  filesCount: number;
  duration: string;
  eventDate: string;
  dateAndTime: string;
  liveStatus: number;
  noteToken: string;
  imageUrl?: string;
  batchTitle?: string;
  batchThumbnail?: string;
}

export interface VideoQuality {
  quality: string;
  streamUrl: string;
}

export interface VideoStream {
  id: string;
  title: string;
  duration: string;
  isLive: boolean;
  noteToken: string;
  defaultQualityIndex?: number;
  qualities: VideoQuality[];
}

export interface BreadcrumbNode {
  id: string;
  title: string;
}

export interface HistoryItem {
  id: string;
  courseId: string;
  batchTitle: string;
  title: string;
  type: 'VIDEO' | 'PDF';
  thumbnail: string;
  timestamp: number;
  completed?: boolean;
  noteToken?: string;
  duration?: string;
}

export type AppView = 'batches' | 'live' | 'favorites' | 'history' | 'course';
export type CourseTab = 'content' | 'live' | 'overview';
