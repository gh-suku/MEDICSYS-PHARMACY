import React from 'react';
import { Globe } from 'lucide-react';
import { LANGUAGE_OPTIONS } from '../i18n/languages';
import { useLanguage } from '../i18n/LanguageProvider';

/**
 * Compact segmented language selector supporting English, Hindi (Devanagari), and Hinglish.
 * Available in 3 layout variants:
 * - 'header': compact desktop pill bar in the site header
 * - 'banner': prominent first-visit choice bar inside the Cookie & Language banner
 * - 'panel': full pill group for Mobile Drawer, Cookie Preferences modal, and Account Settings
 */
export function LanguageSwitcher({ variant = 'header', showIcon = true, onSelect }) {
  const { language, isSwitching, setLanguage, t } = useLanguage();

  const handleChoose = async (code) => {
    await setLanguage(code);
    onSelect?.(code);
  };

  const isCompact = variant === 'header';

  return (
    <div
      className={`lang-switcher lang-switcher--${variant}`}
      role="group"
      aria-label={t('lang.switchAria')}
      aria-busy={isSwitching ? 'true' : undefined}
    >
      {showIcon && (
        <span className="lang-switcher__icon" aria-hidden="true">
          <Globe size={isCompact ? 14 : 15} />
        </span>
      )}
      {LANGUAGE_OPTIONS.map((opt) => {
        const isActive = language === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            className={`lang-pill ${isActive ? 'lang-pill--active' : ''}`}
            aria-pressed={isActive}
            aria-label={opt.ariaLabel}
            lang={opt.htmlLang}
            onClick={() => handleChoose(opt.code)}
          >
            {variant === 'header' ? opt.shortLabel : opt.label}
          </button>
        );
      })}
    </div>
  );
}
