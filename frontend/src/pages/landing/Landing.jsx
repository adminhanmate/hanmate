import { useEffect, useState } from 'react';
import './Landing.css';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  Flame,
  Headphones,
  Mic,
  PenLine,
  Target,
  TrendingUp,
  UsersRound,
} from 'lucide-react';
import Login from '../../features/auth/pages/LoginPage';
import Register from '../../features/auth/pages/RegisterPage';
import ForgotPassword from '../../features/auth/pages/ForgotPasswordPage';
import Header from '../../components/layout/Header';
import Main from '../../components/layout/Main';
import Footer from '../../components/layout/Footer';
// ảnh xoay trang landing
// import heroImage from '../../../public/logo.svg';

const HSK_LEVEL_KEYS = ['hsk1', 'hsk2', 'hsk3', 'hsk4', 'hsk5', 'hsk6'];
const HSK_HANZI = { hsk1: '你好', hsk2: '日常', hsk3: '生活', hsk4: '世界', hsk5: '文化', hsk6: '流利' };
const HSK_LABELS = { hsk1: 'HSK 1', hsk2: 'HSK 2', hsk3: 'HSK 3', hsk4: 'HSK 4', hsk5: 'HSK 5', hsk6: 'HSK 6' };
const HSK_HANZI_PINYIN = { hsk1: 'nǐ hǎo', hsk2: 'rìcháng', hsk3: 'shēnghuó', hsk4: 'shìjiè', hsk5: 'wénhuà', hsk6: 'liúlì' };

const FEATURE_KEYS = ['clearPath', 'practice', 'dailyStreak', 'richMaterials', 'trackProgress', 'community'];
const FEATURE_ICONS = { clearPath: Target, practice: Brain, dailyStreak: Flame, richMaterials: Headphones, trackProgress: TrendingUp, community: UsersRound };

const STEP_KEYS = ['step1', 'step2', 'step3', 'step4'];
const STEP_NUMBERS = { step1: '01', step2: '02', step3: '03', step4: '04' };

export default function Landing() {
  const { t } = useTranslation();
  const [authView, setAuthView] = useState(null);

  const openAuth = (view) => setAuthView(view);
  const closeAuth = () => setAuthView(null);

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === 'Escape') setAuthView(null);
    };
    if (authView) {
      document.addEventListener('keydown', handleEscape);
      document.body.classList.add('login-modal-open');
    } else {
      document.body.classList.remove('login-modal-open');
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.classList.remove('login-modal-open');
    };
  }, [authView]);

  useEffect(() => {
    const elements = document.querySelectorAll('.landing-reveal');
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && entry.target.classList.add('is-visible')),
      { threshold: 0.12 }
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="landing">
      <Header onLoginClick={() => setAuthView('login')} />

      <Main className="landing-main">
        <section className="landing-hero">
          <div className="landing-hero__content landing-reveal">
            <span className="landing-badge">{t('landing.badge')}</span>
            <div className="landing-kicker">{t('landing.kicker')}</div>
            <h1>{t('landing.title')}</h1>
            <p>{t('landing.description')}</p>
            <div className="landing-hero__actions">
              <button type="button" className="landing-button landing-button--primary" onClick={() => openAuth('register')}>{t('landing.cta')}</button>
              <a href="#path" className="landing-button landing-button--ghost">{t('landing.explorePath')} <ArrowDown size={16} strokeWidth={1.5} aria-hidden="true" /></a>
            </div>
            <div className="landing-trust">
              <span><Check size={16} strokeWidth={1.5} aria-hidden="true" /> {t('landing.trust.pace')}</span>
              <span><Check size={16} strokeWidth={1.5} aria-hidden="true" /> {t('landing.trust.noPressure')}</span>
              <span><Check size={16} strokeWidth={1.5} aria-hidden="true" /> {t('landing.trust.anytime')}</span>
            </div>
          </div>

          <div className="landing-hero__visual landing-reveal">
            <div className="hero-card hero-card--streak"><Flame size={16} strokeWidth={1.5} aria-hidden="true" /> <strong>7</strong><small> {t('landing.streakDays')}</small></div>
            <div className="hero-card hero-card--level">HSK 3 <span>+12 XP</span></div>
            <img src="/logo.svg" alt={t('landing.heroImageAlt')} />
            <div className="hero-hanzi-float" lang="zh-Hans">学</div>
          </div>
        </section>

        <section className="landing-stats landing-reveal">
          <div><strong>6</strong><span>{t('landing.stats.hskLevels')}</span></div>
          <div><strong>4</strong><span>{t('landing.stats.coreSkills')}</span></div>
          <div><strong>∞</strong><span>{t('landing.stats.roomToGrow')}</span></div>
          <div><strong>24/7</strong><span>{t('landing.stats.anytime')}</span></div>
        </section>

        <section className="landing-section landing-section--intro landing-reveal">
          <div className="section-heading">
            <span className="section-label">{t('landing.why.label')}</span>
            <h2>{t('landing.why.heading')}</h2>
            <p>{t('landing.why.description')}</p>
          </div>
          <div className="intro-note">
            <span className="intro-note__hanzi" lang="zh-Hans">{t('landing.dailyNote.hanzi')}</span>
            <span className="intro-note__pinyin" lang="zh-Hans">měitiān yìdiǎn diǎn</span>
            <strong>{t('landing.dailyNote.title')}</strong>
            <p>{t('landing.dailyNote.description')}</p>
          </div>
        </section>

        <section className="landing-section" id="path">
          <div className="section-heading section-heading--center landing-reveal">
            <span className="section-label">{t('landing.journeySection.label')}</span>
            <h2>{t('landing.journey')}</h2>
            <p>{t('landing.journeySection.description')}</p>
          </div>
          <div className="hsk-grid">
            {HSK_LEVEL_KEYS.map((key, index) => (
              <article className={`hsk-card landing-reveal hsk-card--${index + 1}`} key={key}>
                <div className="hsk-card__top"><span>{HSK_LABELS[key]}</span><b>{t(`landing.hskLevels.${key}.words`)}</b></div>
                <div className="hsk-card__hanzi" lang="zh-Hans">{HSK_HANZI[key]}</div>
                <div className="hsk-card__pinyin" lang="zh-Hans">{HSK_HANZI_PINYIN[key]}</div>
                <h3>{t(`landing.hskLevels.${key}.title`)}</h3>
                <p>{t(`landing.hskLevels.${key}.desc`)}</p>
                <span className="hsk-card__link">{t('landing.cardExplore')} →</span>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section landing-section--features">
          <div className="section-heading section-heading--center landing-reveal">
            <span className="section-label">{t('landing.features.label')}</span>
            <h2>{t('landing.features.heading')}</h2>
          </div>
          <div className="feature-grid">
            {FEATURE_KEYS.map((key) => {
              const Icon = FEATURE_ICONS[key];
              return (
              <article className="feature-card landing-reveal" key={key}>
                <div className="feature-icon" aria-hidden="true"><Icon size={16} strokeWidth={1.5} /></div>
                <h3>{t(`landing.features.items.${key}.title`)}</h3>
                <p>{t(`landing.features.items.${key}.desc`)}</p>
              </article>
              );
            })}
          </div>
        </section>

        <section className="landing-section landing-section--steps">
          <div className="section-heading landing-reveal">
            <span className="section-label">{t('landing.steps.label')}</span>
            <h2>{t('landing.steps.heading')}</h2>
            <p>{t('landing.steps.description')}</p>
          </div>
          <div className="steps-list">
            {STEP_KEYS.map((key) => (
              <article className="step-card landing-reveal" key={key}>
                <span>{STEP_NUMBERS[key]}</span>
                <div><h3>{t(`landing.steps.items.${key}.title`)}</h3><p>{t(`landing.steps.items.${key}.desc`)}</p></div>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section landing-section--skills">
          <div className="skills-demo landing-reveal">
            <div className="skills-demo__header"><span>{t('landing.skillsDemo.today')}</span><strong><Flame size={16} strokeWidth={1.5} aria-hidden="true" /> {t('landing.skillsDemo.streakBadge')}</strong></div>
            <h3>{t('landing.skillsDemo.goalTitle')}</h3>
            <div className="skill-row"><span><Headphones size={16} strokeWidth={1.5} aria-hidden="true" /> {t('common.skills.LISTENING')}</span><div><i style={{ width: '78%' }} /></div><b>78%</b></div>
            <div className="skill-row"><span><Mic size={16} strokeWidth={1.5} aria-hidden="true" /> {t('common.skills.SPEAKING')}</span><div><i style={{ width: '52%' }} /></div><b>52%</b></div>
            <div className="skill-row"><span><BookOpen size={16} strokeWidth={1.5} aria-hidden="true" /> {t('common.skills.READING')}</span><div><i style={{ width: '91%' }} /></div><b>91%</b></div>
            <div className="skill-row"><span><PenLine size={16} strokeWidth={1.5} aria-hidden="true" /> {t('common.skills.WRITING')}</span><div><i style={{ width: '64%' }} /></div><b>64%</b></div>
            <button type="button">{t('landing.skillsDemo.continueButton')}</button>
          </div>
          <div className="section-heading landing-reveal">
            <span className="section-label">{t('landing.smallWins.label')}</span>
            <h2>{t('landing.smallWins.heading')}</h2>
            <p>{t('landing.smallWins.description')}</p>
            <button type="button" className="text-link" onClick={() => openAuth('register')}>{t('landing.smallWins.createAccount')} <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" /></button>
          </div>
        </section>

        <section className="landing-quote landing-reveal">
          <span>“</span>
          <p>{t('landing.quote.text')}</p>
          <small>{t('landing.quote.author')}</small>
        </section>

        <section className="landing-final landing-reveal">
          <div className="landing-final__hanzi" lang="zh-Hans">{t('landing.final.hanzi')}</div>
          <div className="landing-final__pinyin" lang="zh-Hans">kāishǐ ba</div>
          <span className="section-label">{t('landing.final.label')}</span>
          <h2>{t('landing.final.heading')}</h2>
          <p>{t('landing.final.description')}</p>
          <button type="button" className="landing-button landing-button--primary" onClick={() => openAuth('register')}>{t('landing.startFree')}</button>
        </section>
      </Main>

      <Footer />
      {authView && (
        <div
          className="landing-login-overlay"
          role="dialog"
          aria-modal="true"
          onMouseDown={(event) => event.target === event.currentTarget && closeAuth()}
          onTouchStart={(event) => event.target === event.currentTarget && closeAuth()}
        >
          <div className="landing-login-modal" onClick={(event) => event.stopPropagation()} onMouseDown={(event) => event.stopPropagation()} onTouchStart={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="landing-login-close"
              aria-label={t('common.close')}
              onClick={closeAuth}
            >
              ×
            </button>
            {authView === 'login' && <Login onSwitch={setAuthView} />}
            {authView === 'register' && <Register onSwitch={setAuthView} />}
            {authView === 'forgot' && <ForgotPassword onSwitch={setAuthView} />}
          </div>
        </div>
      )}
    </div>
  );
}
