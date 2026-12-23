import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, BookOpen, Search } from 'lucide-react';
import Pagination from '../../../components/common/Pagination';

export const COURSES_PER_PAGE = 20;

// So khớp không phân biệt hoa/thường và dấu tiếng Việt ("hoi thoai" tìm được "Hội thoại").
function normalize(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Lưới bài học lớn dùng chung cho tab "Bài học" và trang của từng lớp:
 * tìm kiếm theo tên/mô tả, sắp xếp theo HSK, chia trang 20 bài/trang.
 * linkState: state gửi kèm khi mở khóa học (vd { fromClass } để quay lại đúng lớp).
 * showVisibility: hiện nhãn Công khai / Riêng cho lớp trên từng thẻ.
 * leading / actions / summary: nút quay lại, nút "Làm mới"... và dòng thống kê
 * nằm chung một hàng với ô tìm kiếm (thanh công cụ đầu trang).
 */
export default function CourseBrowser({
  courses,
  linkState,
  showVisibility = false,
  idPrefix = 'courses',
  leading = null,
  actions = null,
  summary = null,
}) {
  const { t, i18n } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const [courseSort, setCourseSort] = useState('ascending');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = normalize(keyword);
    const matched = needle
      ? courses.filter((course) => normalize(`${course.title} ${course.description || ''}`).includes(needle))
      : [...courses];
    if (courseSort === 'current') return matched;
    return matched.sort((first, second) => {
      const firstHsk = String(first.title || '').match(/\bHSK\s*(\d+)/i);
      const secondHsk = String(second.title || '').match(/\bHSK\s*(\d+)/i);
      const firstLevel = firstHsk ? Number(firstHsk[1]) : null;
      const secondLevel = secondHsk ? Number(secondHsk[1]) : null;
      const comparison = firstLevel !== null && secondLevel !== null && firstLevel !== secondLevel
        ? firstLevel - secondLevel
        : (first.title || '').localeCompare(second.title || '', i18n.language, { numeric: true, sensitivity: 'base' });
      return courseSort === 'ascending' ? comparison : -comparison;
    });
  }, [courses, keyword, courseSort, i18n.language]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / COURSES_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * COURSES_PER_PAGE;
  const visible = filtered.slice(pageStart, pageStart + COURSES_PER_PAGE);

  function changePage(next) {
    setPage(next);
    document.getElementById(`${idPrefix}-browser`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div id={`${idPrefix}-browser`} className="course-browser">
      <div className="page-toolbar course-browser-toolbar">
        {leading}
        <label className="course-browser-search page-toolbar-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={keyword}
            onChange={(event) => {
              // Đổi từ khóa thì quay về trang 1.
              setKeyword(event.target.value);
              setPage(1);
            }}
            placeholder={t('dashboard.user.searchCourses')}
            aria-label={t('dashboard.user.searchCourses')}
          />
        </label>
        {courses.length > 1 && (
          <select
            id={`${idPrefix}-sort`}
            className="course-browser-sort"
            value={courseSort}
            aria-label={t('dashboard.user.sortCourses')}
            title={t('dashboard.user.sortCourses')}
            onChange={(event) => {
              setCourseSort(event.target.value);
              setPage(1);
            }}
          >
            <option value="ascending">{t('dashboard.user.hskAscending')}</option>
            <option value="descending">{t('dashboard.user.hskDescending')}</option>
            <option value="current">{t('dashboard.user.currentCourseOrder')}</option>
          </select>
        )}
        {summary && <span className="page-toolbar-meta">{summary}</span>}
        {actions && <div className="page-toolbar-actions">{actions}</div>}
      </div>

      {keyword.trim() && (
        <p className="course-browser-result" role="status">
          {t('dashboard.user.searchResult', { count: filtered.length })}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="user-dashboard-empty">
          <Search aria-hidden="true" size={24} />
          <p>{t('dashboard.user.noSearchResult')}</p>
        </div>
      ) : (
        <div className="course-grid user-course-grid">
          {visible.map((course, index) => (
            <Link
              key={course.id}
              to={`/user/courses/${course.id}`}
              state={linkState}
              className="course-card-link dashboard-card"
            >
              {/* Số thứ tự, tên và mũi tên trên cùng một hàng cho thẻ gọn. */}
              <span className="user-course-card-top">
                <span className="user-course-card-index">
                  {String(pageStart + index + 1).padStart(2, '0')}
                </span>
                <h4 className="user-course-card-title">{course.title}</h4>
                <ArrowUpRight aria-hidden="true" size={18} className="user-course-card-arrow" />
              </span>
              {showVisibility && (
                <span
                  className={`material-badge ${course.visibility === 'CLASS' ? 'material-badge-private' : 'material-badge-public'}`}
                  style={{ marginLeft: 0, justifySelf: 'start' }}
                >
                  {course.visibility === 'CLASS' ? t('classes.privateBadge') : t('classes.publicBadge')}
                </span>
              )}
              {course.description && <p className="user-course-card-description">{course.description}</p>}
              <span className="user-course-card-footer">
                <BookOpen aria-hidden="true" size={15} />
                <span>{t('dashboard.user.lessonCount', { count: Number(course.lessonCount) || 0 })}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      <Pagination page={currentPage} pageCount={pageCount} onChange={changePage} />
      {pageCount > 1 && (
        <p className="course-browser-result" style={{ textAlign: 'center' }}>
          {t('common.pagination.summary', {
            from: pageStart + 1,
            to: Math.min(pageStart + COURSES_PER_PAGE, filtered.length),
            total: filtered.length,
          })}
        </p>
      )}
    </div>
  );
}
