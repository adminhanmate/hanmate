import { useTranslation } from 'react-i18next';

/**
 * Chọn phạm vi hiển thị cho bài học lớn hoặc tài liệu:
 * - PUBLIC: mọi người dùng đều thấy.
 * - CLASS: chỉ thành viên đã được duyệt của các lớp được chọn (và chủ sở hữu, admin).
 * value = { visibility, classIds }, onChange nhận object mới cùng dạng.
 */
export default function VisibilityPicker({ value, classes, onChange, kind = 'course', disabled = false }) {
  const { t } = useTranslation();
  const visibility = value?.visibility || 'PUBLIC';
  const classIds = value?.classIds || [];
  const name = `visibility-${kind}`;

  function setVisibility(next) {
    onChange({ visibility: next, classIds });
  }

  function toggleClass(classId, checked) {
    const nextIds = checked ? [...new Set([...classIds, classId])] : classIds.filter((id) => id !== classId);
    onChange({ visibility, classIds: nextIds });
  }

  return (
    <fieldset className="visibility-picker" disabled={disabled} style={{ margin: 0 }}>
      <legend style={{ padding: '0 4px', fontWeight: 600 }}>{t('classes.visibilityLabel')}</legend>
      <div className="visibility-picker-options">
        <label>
          <input
            type="radio"
            name={name}
            value="PUBLIC"
            checked={visibility === 'PUBLIC'}
            onChange={() => setVisibility('PUBLIC')}
            style={{ width: 'auto' }}
          />
          {t('classes.visibilityPublic')}
        </label>
        <label>
          <input
            type="radio"
            name={name}
            value="CLASS"
            checked={visibility === 'CLASS'}
            onChange={() => setVisibility('CLASS')}
            style={{ width: 'auto' }}
          />
          {t('classes.visibilityClass')}
        </label>
      </div>

      <div className="visibility-picker-hint">
        {visibility === 'PUBLIC'
          ? t(kind === 'material' ? 'classes.visibilityPublicHintMaterial' : 'classes.visibilityPublicHint')
          : t(kind === 'material' ? 'classes.visibilityClassHintMaterial' : 'classes.visibilityClassHint')}
      </div>

      {visibility === 'CLASS' && (
        classes.length === 0 ? (
          <div className="visibility-picker-hint" style={{ color: '#b45309', opacity: 1 }}>
            {t('classes.noClassesForVisibility')}
          </div>
        ) : (
          <div className="visibility-picker-classes">
            {classes.map((cls) => (
              <label key={cls.id}>
                <input
                  type="checkbox"
                  checked={classIds.includes(cls.id)}
                  onChange={(e) => toggleClass(cls.id, e.target.checked)}
                  style={{ width: 'auto' }}
                />
                {cls.name}
              </label>
            ))}
          </div>
        )
      )}
    </fieldset>
  );
}

/** Phạm vi CLASS mà chưa chọn lớp nào thì không hợp lệ. */
export function isVisibilityValid(value) {
  return value?.visibility !== 'CLASS' || (value.classIds || []).length > 0;
}
