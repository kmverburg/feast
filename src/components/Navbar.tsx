import React, { useEffect, useRef, useState } from 'react';
import { Recipe } from '../types/recipe';
import { recipeMatchesQuery } from '../services/search';
import { useReviewCount } from '../services/reviewWatcher';
import { Loader2, AlertTriangle, UtensilsCrossed, ShoppingBag, Settings, Sun, Moon, Search, Plus, CalendarDays, X } from 'lucide-react';

interface NavbarProps {
  currentTab: 'recipes' | 'meals' | 'shopping' | 'settings';
  setCurrentTab: (tab: 'recipes' | 'meals' | 'shopping' | 'settings') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onOpenImportModal: () => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  language: 'nl' | 'en';
  setLanguage: (language: 'nl' | 'en') => void;
  importBusy: number;
  importFailed: number;
  onOpenActivity: () => void;
  recipes: Recipe[];
  // True while a recipe is open: the list is not visible then, so results drop down under the field
  showSearchDropdown: boolean;
  onSelectRecipe: (recipe: Recipe) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  searchQuery,
  setSearchQuery,
  onOpenImportModal,
  theme,
  toggleTheme,
  language,
  setLanguage,
  importBusy,
  importFailed,
  onOpenActivity,
  recipes,
  showSearchDropdown,
  onSelectRecipe,
}) => {
  const reviewCount = useReviewCount();
  const boxRef = useRef<HTMLDivElement>(null);
  const [debounced, setDebounced] = useState(searchQuery);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Short debounce so the filter does not run on every keystroke; clearing is instant
  useEffect(() => {
    if (!searchQuery.trim()) {
      setDebounced('');
      return;
    }
    const id = window.setTimeout(() => setDebounced(searchQuery), 150);
    return () => window.clearTimeout(id);
  }, [searchQuery]);

  useEffect(() => {
    setDropdownOpen(!!searchQuery.trim());
  }, [searchQuery]);

  // Tap/click outside closes the dropdown
  useEffect(() => {
    const onDown = (e: Event) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setDropdownOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, []);

  const results = React.useMemo(
    () => (showSearchDropdown && debounced.trim() ? recipes.filter((r) => recipeMatchesQuery(r, debounced)).slice(0, 8) : []),
    [recipes, debounced, showSearchDropdown]
  );
  const dropdownVisible = showSearchDropdown && dropdownOpen && !!searchQuery.trim() && debounced.trim() === searchQuery.trim();
  const titleOf = (r: Recipe) => (language === 'en' && r.titleEn ? r.titleEn : r.title);
  return (
    <>
      {/* Desktop & Header Bar */}
      <header className="navbar-header">
        <div className="navbar-container">
          <div className="brand" onClick={() => setCurrentTab('recipes')}>
            <div className="brand-icon">
              <UtensilsCrossed size={24} color="#ffffff" />
            </div>
            <span className="brand-name">Feast</span>
            {(import.meta as any).env?.VITE_APP_ENV === 'preview' && <span className="env-badge">TEST</span>}
          </div>

          <div className="search-box" ref={boxRef}>
            <Search size={18} className="search-icon" />
            <input
              type="text"
              aria-label="Search recipes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (showSearchDropdown && dropdownOpen) setDropdownOpen(false);
                  else setSearchQuery('');
                }
              }}
              onFocus={() => {
                if (searchQuery.trim()) setDropdownOpen(true);
              }}
              className="search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear search"
                title="Clear search"
                onClick={(e) => {
                  setSearchQuery('');
                  (e.currentTarget.previousElementSibling as HTMLInputElement | null)?.focus();
                }}
              >
                <X size={16} />
              </button>
            )}
            {dropdownVisible && (
              <ul className="search-dropdown" role="listbox" aria-label="Search results">
                {results.length === 0 ? (
                  <li className="search-dropdown-empty">{language === 'nl' ? 'Geen recepten gevonden' : 'No recipes found'}</li>
                ) : (
                  results.map((r) => (
                    <li key={r.id} role="option" aria-selected={false}>
                      <button
                        type="button"
                        className="search-dropdown-item"
                        onClick={() => {
                          setDropdownOpen(false);
                          setSearchQuery('');
                          onSelectRecipe(r);
                        }}
                      >
                        <span className="search-dropdown-title">{titleOf(r)}</span>
                        {r.category && <span className="search-dropdown-meta">{r.category}</span>}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          <div className="nav-actions">
            <button className={`nav-desktop-only btn btn-secondary btn-sm ${currentTab === 'meals' ? 'active' : ''}`} onClick={() => setCurrentTab('meals')} title="Meals">
              <CalendarDays size={16} />
              <span>Meals</span>
            </button>
            <button className={`nav-desktop-only btn btn-secondary btn-sm ${currentTab === 'shopping' ? 'active' : ''}`} onClick={() => setCurrentTab('shopping')} title="Shopping List">
              <ShoppingBag size={16} />
              <span>Shopping</span>
            </button>
            <button className="nav-desktop-only btn btn-outline btn-sm" onClick={onOpenImportModal}>
              <Plus size={16} />
              <span>Add</span>
            </button>
            {(importBusy > 0 || importFailed > 0) && (
              <button
                className={`import-chip ${importFailed > 0 && importBusy === 0 ? 'failed' : ''}`}
                onClick={onOpenActivity}
                title="Open the activity log"
              >
                {importBusy > 0 ? <Loader2 size={14} className="spin-icon" /> : <AlertTriangle size={14} />}
                <span>{importBusy > 0 ? `Importing ${importBusy}` : `${importFailed} failed`}</span>
              </button>
            )}
            <div className="lang-toggle-group">
              <button
                className={`lang-btn ${language === 'nl' ? 'active' : ''}`}
                onClick={() => setLanguage('nl')}
                title="Toon recepten in het Nederlands"
              >
                <span className="lang-flag">🇳🇱</span> NL
              </button>
              <button
                className={`lang-btn ${language === 'en' ? 'active' : ''}`}
                onClick={() => setLanguage('en')}
                title="Show recipes in English"
              >
                <span className="lang-flag">🇬🇧</span> EN
              </button>
            </div>
            <button className="btn btn-secondary btn-icon" onClick={toggleTheme} title="Toggle Dark/Light Mode">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className={`nav-desktop-only btn btn-secondary btn-icon ${currentTab === 'settings' ? 'active' : ''}`} onClick={() => setCurrentTab('settings')} title="Settings & Backup">
              <Settings size={18} />
              {reviewCount > 0 && <span className="review-dot" aria-label={`${reviewCount} recipes to check`}>{reviewCount}</span>}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Floating Bottom Bar */}
      <nav className="mobile-bottom-nav">
        <button
          className={`mobile-nav-item ${currentTab === 'recipes' ? 'active' : ''}`}
          onClick={() => setCurrentTab('recipes')}
        >
          <UtensilsCrossed size={20} />
          <span>Recipes</span>
        </button>

        <button
          className={`mobile-nav-item ${currentTab === 'meals' ? 'active' : ''}`}
          onClick={() => setCurrentTab('meals')}
        >
          <CalendarDays size={20} />
          <span>Meals</span>
        </button>

        <button
          className={`mobile-nav-item ${currentTab === 'shopping' ? 'active' : ''}`}
          onClick={() => setCurrentTab('shopping')}
        >
          <ShoppingBag size={20} />
          <span>Shopping</span>
        </button>

        <button
          className="mobile-nav-item"
          onClick={onOpenImportModal}
        >
          <Plus size={20} />
          <span>Add</span>
        </button>

        <button
          className={`mobile-nav-item ${currentTab === 'settings' ? 'active' : ''}`}
          onClick={() => setCurrentTab('settings')}
        >
          <span className="nav-icon-wrap">
            <Settings size={20} />
            {reviewCount > 0 && <span className="review-dot" aria-label={`${reviewCount} recipes to check`}>{reviewCount}</span>}
          </span>
          <span>Settings</span>
        </button>
      </nav>

      <style>{`
        .navbar-header {
          background: var(--bg-secondary);
          border-bottom: 1px solid var(--border-color);
          position: sticky;
          top: 0;
          z-index: 100;
          backdrop-filter: blur(12px);
        }
        .navbar-container {
          max-width: 1280px;
          margin: 0 auto;
          padding: 0.85rem 1.5rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1.5rem;
        }
        .brand {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          cursor: pointer;
          user-select: none;
        }
        .brand-icon {
          width: 40px;
          height: 40px;
          border-radius: 12px;
          background: var(--accent-gradient);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 12px var(--accent-glow);
        }
        .brand-name {
          font-family: var(--font-heading);
          font-size: 1.4rem;
          font-weight: 800;
          color: var(--text-main);
        }
        .brand-highlight {
          color: var(--accent-primary);
        }
        .env-badge {
          background: #dc2626;
          color: #ffffff;
          font-size: 0.65rem;
          font-weight: 800;
          padding: 0.15rem 0.45rem;
          border-radius: var(--radius-full);
          letter-spacing: 0.05em;
        }
        .import-chip {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.3rem 0.65rem;
          border-radius: var(--radius-full);
          border: 1px solid var(--accent-primary);
          background: var(--badge-bg);
          color: var(--badge-text);
          font-size: 0.78rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .import-chip.failed {
          border-color: #ef4444;
          color: #ef4444;
          background: rgba(239, 68, 68, 0.1);
        }
        .lang-toggle-group {
          display: flex;
          gap: 0.25rem;
          background: var(--bg-primary);
          border: 1px solid var(--border-color);
          padding: 0.25rem;
          border-radius: var(--radius-md);
        }
        .lang-btn {
          padding: 0.3rem 0.6rem;
          border-radius: var(--radius-sm);
          border: none;
          background: none;
          color: var(--text-muted);
          font-weight: 700;
          font-size: 0.8rem;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }
        .lang-btn.active {
          background: var(--accent-primary);
          color: #ffffff;
        }
        .lang-btn:hover:not(.active) {
          background: var(--bg-card-hover);
        }
        .review-dot {
          position: absolute;
          top: -6px;
          right: -6px;
          min-width: 18px;
          height: 18px;
          padding: 0 5px;
          border-radius: 9px;
          background: #ef4444;
          color: #fff;
          font-size: 0.7rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .nav-icon-wrap { position: relative; display: inline-flex; }
        .btn-icon { position: relative; }
        .search-box {
          position: relative;
          flex: 1;
          max-width: 480px;
        }
        .search-icon {
          position: absolute;
          left: 1rem;
          top: 50%;
          transform: translateY(-50%);
          color: var(--text-dim);
        }
        .search-input {
          width: 100%;
          padding: 0.8rem 2.5rem 0.8rem 2.75rem;
          background: var(--bg-input);
          border: 1px solid var(--border-color);
          border-radius: var(--radius-full);
          color: var(--text-main);
          font-size: 1rem;
          outline: none;
          transition: all 0.2s ease;
        }
        .search-clear {
          position: absolute;
          right: 0.5rem;
          top: 50%;
          transform: translateY(-50%);
          display: flex;
          align-items: center;
          justify-content: center;
          width: 26px;
          height: 26px;
          border: none;
          border-radius: 50%;
          background: var(--bg-card-hover);
          color: var(--text-muted);
          cursor: pointer;
        }
        .search-dropdown {
          position: absolute;
          top: calc(100% + 6px);
          left: 0;
          right: 0;
          margin: 0;
          padding: 0.35rem;
          list-style: none;
          background: var(--bg-secondary);
          border: 1px solid var(--border-color);
          border-radius: var(--radius-md);
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
          max-height: min(60vh, 420px);
          overflow-y: auto;
          z-index: 200;
        }
        .search-dropdown-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 0.75rem;
          width: 100%;
          padding: 0.65rem 0.75rem;
          border: none;
          border-radius: var(--radius-sm);
          background: none;
          color: var(--text-main);
          font-size: 0.95rem;
          text-align: left;
          cursor: pointer;
        }
        .search-dropdown-item:hover,
        .search-dropdown-item:focus-visible { background: var(--bg-card-hover); outline: none; }
        .search-dropdown-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .search-dropdown-meta { flex-shrink: 0; font-size: 0.75rem; color: var(--text-muted); }
        .search-dropdown-empty { padding: 0.65rem 0.75rem; color: var(--text-muted); font-size: 0.9rem; }
        .search-clear:hover { color: var(--text-main); }
        .search-input:focus {
          border-color: var(--accent-primary);
          box-shadow: 0 0 0 3px var(--accent-glow);
        }
        .nav-actions {
          display: flex;
          align-items: center;
          gap: 0.75rem;
        }
        .mobile-bottom-nav {
          display: none;
        }

        @media (max-width: 767px) {
          .nav-actions .btn span {
            display: none;
          }
          /* These actions live in the bottom bar on mobile; keeping them here made the header wider than the page */
          .nav-desktop-only {
            display: none;
          }
          .navbar-container {
            padding: 0.85rem 1rem;
            gap: 0.5rem;
          }
          .lang-flag {
            display: none;
          }
          .import-chip span {
            display: none;
          }
          .import-chip {
            padding: 0.35rem;
          }
          .lang-toggle-group {
            flex-shrink: 0;
          }
          .search-input {
            min-width: 0;
            padding: 0.8rem 2.25rem 0.8rem 2.5rem;
          }
          .search-icon {
            left: 0.8rem;
          }
          /* the field is narrow on a phone: let the results use the full width under the header */
          .search-dropdown {
            position: fixed;
            top: 72px;
            left: 0.75rem;
            right: 0.75rem;
          }
          .search-box {
            flex: 1 1 140px;
          }
          /* the logo is enough on a phone: the room goes to the search field */
          .brand-name {
            display: none;
          }
          .brand,
          .search-box,
          .nav-actions {
            min-width: 0;
          }
          .mobile-bottom-nav {
            display: flex;
            position: fixed;
            bottom: 0;
            left: 0;
            right: 0;
            height: 70px;
            background: var(--bg-secondary);
            border-top: 1px solid var(--border-color);
            align-items: center;
            justify-content: space-around;
            z-index: 900;
            box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.3);
          }
          .mobile-nav-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 0.25rem;
            background: none;
            border: none;
            color: var(--text-muted);
            font-size: 0.72rem;
            font-weight: 500;
            white-space: nowrap;
            cursor: pointer;
            width: 16%;
            height: 100%;
          }
          .mobile-nav-item.active {
            color: var(--accent-primary);
          }
        }
      `}</style>
    </>
  );
};
