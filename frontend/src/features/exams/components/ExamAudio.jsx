import MaterialViewer from '../../../components/common/MaterialViewer';

/**
 * Phát phần nghe của một câu hỏi.
 * - UPLOAD: file /course-files/... (mp3, m4a, mp4...) -> thẻ <audio> (phát được cả tiếng của video).
 * - YOUTUBE / DRIVE: nhúng trình phát như tài liệu bài học.
 */
export default function ExamAudio({ audioUrl, audioSource, title, accessToken }) {
  if (!audioUrl) return null;
  if (audioSource === 'UPLOAD') {
    return (
      <audio className="exam-audio" controls preload="metadata" controlsList="nodownload">
        <source src={audioUrl} />
      </audio>
    );
  }
  return (
    <div className="exam-audio exam-audio-embed">
      <MaterialViewer
        material={{ sourceType: audioSource, fileType: 'VIDEO', fileUrl: audioUrl, title: title || 'audio' }}
        accessToken={accessToken}
        compact
      />
    </div>
  );
}
