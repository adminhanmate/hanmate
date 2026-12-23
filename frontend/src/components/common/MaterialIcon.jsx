import {
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
} from 'lucide-react';

/** Biểu tượng theo loại tài liệu (PDF, Word, PowerPoint, video, audio, ảnh...). */
export default function MaterialIcon({ material }) {
  const format = String(material?.fileFormat || '').toLowerCase();
  let Icon = FileText;
  let tone = 'doc';
  if (material?.sourceType === 'YOUTUBE' || material?.fileType === 'VIDEO') {
    Icon = FileVideo;
    tone = 'video';
  } else if (material?.fileType === 'AUDIO') {
    Icon = FileAudio;
    tone = 'audio';
  } else if (material?.fileType === 'IMAGE') {
    Icon = FileImage;
    tone = 'image';
  } else if (['ppt', 'pptx', 'odp', 'key'].includes(format)) {
    Icon = Presentation;
    tone = 'slide';
  } else if (['xls', 'xlsx', 'csv', 'ods'].includes(format)) {
    Icon = FileSpreadsheet;
    tone = 'sheet';
  } else if (format === 'pdf') {
    tone = 'pdf';
  }
  return (
    <span className={`material-file-icon material-file-icon-${tone}`} aria-hidden="true">
      <Icon size={18} />
    </span>
  );
}
