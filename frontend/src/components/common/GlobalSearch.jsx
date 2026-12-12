import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Search, X } from 'lucide-react';
import { useAuth } from '../../features/auth/AuthContext';
import NavIcon from './NavIcon';

export default function GlobalSearch({ navItems = [] }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const inputRef = useRef(null);

  const items = useMemo(() => {
    const role = user?.role;
    const common = [
      { key: 'profile', label: t('profile.title'), description: t('globalSearch.profileDescription'), icon: 'user', to: '/profile' },
    ];
    if (role === 'USER') {
      common.push(
        { key: 'user-home', label: t('globalSearch.userCourses'), description: t('globalSearch.userCoursesDescription'), icon: 'book', to: '/user' },
        { key: 'user-exam', label: t('globalSearch.exam'), description: t('globalSearch.examDescription'), icon: 'exam', to: '/user/exam' },
      );
    }
    if (role === 'TEACHER') {
      common.push(
        { key: 'teacher', label: t('globalSearch.students'), description: t('globalSearch.studentsDescription'), icon: 'graduation', to: '/teacher' },
        { key: 'teacher-learning', label: t('globalSearch.learning'), description: t('globalSearch.userCoursesDescription'), icon: 'book', to: '/user' },
        { key: 'courses', label: t('globalSearch.courses'), description: t('globalSearch.coursesDescription'), icon: 'book', to: '/courses/manage' },
        { key: 'materials', label: t('globalSearch.materials'), description: t('globalSearch.materialsDescription'), icon: 'folder', to: '/courses/materials' },
      );
    }
    if (role === 'ADMIN') {
      common.push(
        { key: 'admin', label: t('globalSearch.admin'), description: t('globalSearch.adminDescription'), icon: 'shield', to: '/admin' },
        { key: 'courses', label: t('globalSearch.courses'), description: t('globalSearch.coursesDescription'), icon: 'book', to: '/courses/manage' },
        { key: 'materials', label: t('globalSearch.materials'), description: t('globalSearch.materialsDescription'), icon: 'folder', to: '/courses/materials' },
      );
    }
    return [...navItems.filter((item) => item.to), ...common].reduce((acc, item) => {
      if (!acc.some((x) => x.to === item.to)) acc.push(item);
      return acc;
    }, []);
  }, [navItems, user?.role, t]);

  const results = useMemo(() => {
    const q = keyword.trim().toLocaleLowerCase();
    if (!q) return items.slice(0, 8);
    return items.filter((item) => `${item.label} ${item.description}`.toLocaleLowerCase().includes(q)).slice(0, 8);
  }, [items, keyword]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
        return;
      }
      if (open && event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [open]);

  function openResult(to) {
    setOpen(false);
    setKeyword('');
    navigate(to);
  }

  return (
    <>
      <button type="button" className="global-search-trigger" onClick={() => setOpen(true)} aria-label={t('globalSearch.search')}>
        <span aria-hidden="true"><Search size={16} strokeWidth={1.5} /></span>
        <span className="global-search-trigger-label">{t('globalSearch.search')}</span>
        <kbd>Ctrl K</kbd>
      </button>

      {open && (
        <div className="global-search-overlay" onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}>
          <div className="global-search-dialog" role="dialog" aria-modal="true" aria-label={t('globalSearch.search')}>
            <div className="global-search-input-wrap">
              <span aria-hidden="true"><Search size={16} strokeWidth={1.5} /></span>
              <input
                ref={inputRef}
                type="search"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder={t('globalSearch.placeholder')}
              />
              <button type="button" className="global-search-close" onClick={() => setOpen(false)} aria-label={t('globalSearch.close')}><X size={16} strokeWidth={1.5} /></button>
            </div>

            <div className="global-search-results">
              {results.length > 0 ? results.map((item) => (
                <button type="button" className="global-search-result" key={item.key} onClick={() => openResult(item.to)}>
                  <span className="global-search-result-icon" aria-hidden="true"><NavIcon icon={item.icon || 'arrow'} /></span>
                  <span className="global-search-result-copy">
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                  </span>
                  <span className="global-search-arrow" aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></span>
                </button>
              )) : (
                <div className="global-search-empty">{t('globalSearch.noResults')}</div>
              )}
            </div>
            <div className="global-search-footer">{t('globalSearch.footer')}</div>
          </div>
        </div>
      )}
    </>
  );
}
