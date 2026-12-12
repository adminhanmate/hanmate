import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { LockKeyhole, LogOut, UserRound } from 'lucide-react';
import { useAuth } from '../../features/auth/AuthContext';
import { getHomePathForRole } from '../../app/routing/roleHome';

import LanguageSwitcher from '../common/LanguageSwitcher';
import ThemeToggle from '../common/ThemeToggle';

import './MobileMenu.css';

export default function MobileMenu({
    isOpen,
    onClose,
    onLoginClick,
}) {
    const { t } = useTranslation();

    const {
        user,
        loading,
        logout,
    } = useAuth();

    const navigate = useNavigate();

    const homePath = user
        ? getHomePathForRole(user.role)
        : '/';

    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        document.addEventListener(
            'keydown',
            handleKeyDown
        );

        const htmlOverflow =
            document.documentElement.style.overflow;

        const bodyOverflow =
            document.body.style.overflow;

        document.documentElement.style.overflow =
            'hidden';

        document.body.style.overflow =
            'hidden';

        return () => {
            document.removeEventListener(
                'keydown',
                handleKeyDown
            );

            document.documentElement.style.overflow =
                htmlOverflow;

            document.body.style.overflow =
                bodyOverflow;
        };
    }, [isOpen, onClose]);

    // logon
    async function handleLogout() {
        try {
            await logout();
        } catch (error) {
            console.warn(
                'Logout API failed:',
                error
            );
        } finally {
            onClose();
            navigate('/', {
                replace: true,
            });
        }
    }

    return (
        <div
            className={`mobile-menu ${isOpen
                ? 'mobile-menu--open'
                : ''
                }`}
        >

            {/* OVERLAY */}
            <div
                className="mobile-menu__overlay"
                onClick={onClose}
                aria-hidden="true"
            />

            {/* PANEL */}
            <aside
                className="mobile-menu__panel"
                onClick={(event) =>
                    event.stopPropagation()
                }
            >

                <div className="mobile-menu__header">
                    <span className="mobile-menu__title">
                        {t('header.menu')}
                    </span>
                </div>

                <nav className="mobile-menu__nav">
                    <div className="mobile-menu__nav-item">
                        <span className="mobile-menu__label">
                            {t('header.interface')}
                        </span>
                        <ThemeToggle />
                    </div>

                    <div className="mobile-menu__nav-item">
                        <span className="mobile-menu__label">
                            {t('header.language')}
                        </span>
                        <LanguageSwitcher />
                    </div>

                    <div className="mobile_login">
                        {/* USER */}
                        {loading ? null : user ? (
                            <>
                                <Link
                                    to={homePath}
                                    className="mobile-menu__link"
                                    onClick={onClose}
                                >
                                    <span aria-hidden="true"><UserRound size={16} strokeWidth={1.5} /></span>
                                    <span>{t('header.dashboard')}</span>
                                </Link>

                                <button
                                    type="button"
                                    className="mobile-menu__link mobile-menu__logout"
                                    onClick={handleLogout}
                                >
                                    <span aria-hidden="true"><LogOut size={16} strokeWidth={1.5} /></span>
                                    <span>{t('dashboard.logout')}</span>
                                </button>
                            </>
                        ) : (
                            <button
                                type="button"
                                className="mobile-menu__link mobile-menu__login"
                                onClick={() => {
                                    // Đóng mobile menu
                                    onClose();

                                    // Mở trang/modal đăng nhập
                                    if (onLoginClick) {
                                        onLoginClick();
                                    }
                                }}
                            >
                                <span aria-hidden="true"><LockKeyhole size={16} strokeWidth={1.5} /></span>
                                <span>{t('header.login')}</span>
                            </button>
                        )}
                    </div>
                </nav>
            </aside>
        </div>
    );
}