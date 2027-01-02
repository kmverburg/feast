import React, { useRef, useState } from 'react';
import { enqueueImport } from '../services/importQueue';
import { photoToScanDataUrl } from '../services/imageService';
import { showToast } from '../services/toast';
import { MAX_FILE_BYTES, SavedPage, SavedPageError, readSavedPage } from '../services/savedPage';
import { Globe, Camera, Upload, Sparkles, X, Clipboard, PenLine, FileText } from 'lucide-react';

type Tab = 'url' | 'paste' | 'photo' | 'page' | 'manual';

type Device = 'android' | 'iphone' | 'computer';
const detectDevice = (): Device => {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'iphone';
  return 'computer';
};

// Short steps to save a page, the device in use first
const SAVE_STEPS: Record<Device, { title: string; steps: string[] }> = {
  computer: {
    title: 'On a computer',
    steps: [
      'Chrome, Brave or Edge: press Ctrl+S (Cmd+S on a Mac). Choose "Webpage, HTML only" or "Webpage, Complete" as the type.',
      'Firefox: press Ctrl+S (Cmd+S on a Mac). Choose "Web Page, HTML only" or "Web Page, complete".',
      'Safari: choose File > Save As and set Format to "Page Source". Not "Web Archive".',
      'Then choose the saved .html file here, or drop it on the box.',
    ],
  },
  android: {
    title: 'On an Android phone',
    steps: [
      'Chrome: tap the three dots, then Download. The page is saved as an .mhtml file in your Downloads.',
      'Choose that file here. The AI reads the text of the page, so this needs the AI key.',
    ],
  },
  iphone: {
    title: 'On an iPhone or iPad',
    steps: [
      'Safari on an iPhone cannot save a page as an HTML file, so this option does not work there.',
      'Copy the recipe text and use "Paste text" instead, or paste the link in "Web URL".',
    ],
  },
};
const DEVICE_ORDER: Record<Device, Device[]> = {
  computer: ['computer', 'android', 'iphone'],
  android: ['android', 'computer', 'iphone'],
  iphone: ['iphone', 'computer', 'android'],
};


interface RecipeImportModalProps {
  onManualAdd: () => void;
  onClose: () => void;
}

// The dialog only queues the import: it closes at once, the work happens in the background
// (see importQueue) and a notification tells you when the recipe is in.
export const RecipeImportModal: React.FC<RecipeImportModalProps> = ({ onManualAdd, onClose }) => {
  const [activeTab, setActiveTab] = useState<Tab>('url');
  const [urlInput, setUrlInput] = useState('');
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [pasteInput, setPasteInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [page, setPage] = useState<{ name: string; data: SavedPage } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [device] = useState(detectDevice);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const queued = (label: string) => {
    showToast({ kind: 'info', message: `Import started: ${label}. You can keep using the app; you'll get a notification when it's done.` });
    onClose();
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const url = urlInput.trim();
    if (!url) return;
    enqueueImport({ kind: 'url', url });
    queued(url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60));
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteInput.trim()) return;
    enqueueImport({ kind: 'text', text: pasteInput });
    queued('pasted text');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setSelectedFile(file);
    try {
      setImagePreview(await photoToScanDataUrl(file));
    } catch (err) {
      setSelectedFile(null);
      setErrorMsg(err instanceof Error ? err.message : 'Could not read that photo.');
    }
  };

  const handlePhotoSubmit = async () => {
    if (!selectedFile || !imagePreview) return;
    setBusy(true);
    enqueueImport({ kind: 'photo', dataUrl: imagePreview, fileName: selectedFile.name });
    setBusy(false);
    queued(selectedFile.name);
  };

  const readPageFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    setPage(null);
    try {
      if (file.size > MAX_FILE_BYTES) throw new SavedPageError('That file is too big (over 30 MB).');
      setPage({ name: file.name, data: readSavedPage(await file.text(), file.name) });
    } catch (err) {
      setErrorMsg(err instanceof SavedPageError ? err.message : 'Could not read that file.');
    }
  };

  const handlePageSubmit = () => {
    if (!page) return;
    try {
      enqueueImport({ kind: 'page', text: page.data.text, fileName: page.name, pageKind: page.data.kind, sourceUrl: page.data.sourceUrl });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start the import.');
      return;
    }
    queued(page.name);
  };

  const switchTab = (tab: Tab) => {
    setActiveTab(tab);
    setErrorMsg('');
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content import-modal">
        <div className="modal-header">
          <div className="import-modal-title">
            <Sparkles size={22} color="var(--accent-primary)" />
            <h2>Add recipe</h2>
          </div>
          <button className="btn btn-secondary btn-icon" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {/* Tab Selection */}
          <div className="import-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={activeTab === 'url'} className={`import-tab ${activeTab === 'url' ? 'active' : ''}`} onClick={() => switchTab('url')}>
              <Globe size={18} />
              <span>Web URL</span>
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'paste'} className={`import-tab ${activeTab === 'paste' ? 'active' : ''}`} onClick={() => switchTab('paste')}>
              <Clipboard size={18} />
              <span>Paste text</span>
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'photo'} className={`import-tab ${activeTab === 'photo' ? 'active' : ''}`} onClick={() => switchTab('photo')}>
              <Camera size={18} />
              <span>Photo</span>
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'page'} className={`import-tab ${activeTab === 'page' ? 'active' : ''}`} onClick={() => switchTab('page')}>
              <FileText size={18} />
              <span>Saved page</span>
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'manual'} className={`import-tab ${activeTab === 'manual' ? 'active' : ''}`} onClick={() => switchTab('manual')}>
              <PenLine size={18} />
              <span>Add manually</span>
            </button>
          </div>

          {/* Manual Tab Content */}
          {activeTab === 'manual' && (
            <div className="tab-content">
              <p className="tab-hint">Type in a recipe yourself: title, ingredients and steps.</p>
              <button className="btn btn-primary" onClick={onManualAdd}>
                <PenLine size={18} />
                <span>Start a blank recipe</span>
              </button>
            </div>
          )}

          {/* URL Tab Content */}
          {activeTab === 'url' && (
            <form onSubmit={handleUrlSubmit} className="tab-content">
              <p className="tab-hint">
                Paste a recipe link from websites like Sally's Baking Addiction, Cookmate, BBC Good Food, AllRecipes, or any blog.
                The recipe is imported in the background and saved when it is ready.
              </p>

              <div className="input-group">
                <label className="input-label">Recipe Web URL</label>
                <input
                  type="url"
                  required
                  placeholder="https://sallysbakingaddiction.com/homemade-pizza-crust-recipe/"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="input-field"
                />
              </div>

              <div className="sample-urls">
                <span className="sample-label">Try recipe link:</span>
                <button
                  type="button"
                  className="sample-btn"
                  onClick={() => setUrlInput('https://sallysbakingaddiction.com/homemade-pizza-crust-recipe/')}
                >
                  Sally's Homemade Pizza Dough
                </button>
              </div>

              <button type="submit" className="btn btn-primary w-full">
                <Sparkles size={18} />
                <span>Import Recipe</span>
              </button>
            </form>
          )}

          {/* Paste HTML / Text Tab Content */}
          {activeTab === 'paste' && (
            <form onSubmit={handlePasteSubmit} className="tab-content">
              <p className="tab-hint">
                Paste copied webpage HTML or recipe text directly. This also works for sites that block automated access.
              </p>

              <div className="input-group">
                <label className="input-label">Recipe HTML or Text Content</label>
                <textarea
                  required
                  placeholder="Paste copied text or HTML from website here..."
                  value={pasteInput}
                  onChange={(e) => setPasteInput(e.target.value)}
                  className="textarea-field paste-area"
                />
              </div>

              <button type="submit" className="btn btn-primary w-full">
                <Sparkles size={18} />
                <span>Import Pasted Content</span>
              </button>
            </form>
          )}

          {/* Photo tab content */}
          {activeTab === 'photo' && (
            <div className="tab-content">
              <p className="tab-hint">Upload a photo or screenshot of a cookbook page or recipe card. The AI reads it, which can take a minute.</p>

              {imagePreview ? (
                <div className="file-dropzone card">
                  <div className="image-preview-container">
                    <img src={imagePreview} alt="Recipe Preview" className="uploaded-preview" />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm change-img-btn"
                      onClick={() => { setSelectedFile(null); setImagePreview(null); }}
                    >
                      Change Photo
                    </button>
                  </div>
                </div>
              ) : (
                <div className="photo-choices">
                  <label className="file-dropzone card photo-choice">
                    <Upload size={36} color="var(--accent-primary)" />
                    <span className="dropzone-title">Upload a photo</span>
                    <span className="dropzone-sub">Click or drop here</span>
                    <input type="file" accept="image/*" onChange={handleFileChange} className="file-input-hidden" />
                  </label>
                  {/* capture asks phones to open the camera straight away */}
                  <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileChange} hidden />
                  <button type="button" className="file-dropzone card photo-choice" onClick={() => cameraInputRef.current?.click()}>
                    <Camera size={36} color="var(--accent-primary)" />
                    <span className="dropzone-title">Take a photo</span>
                    <span className="dropzone-sub">Use the camera</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={!selectedFile || !imagePreview || busy}
                onClick={handlePhotoSubmit}
                className="btn btn-primary w-full"
              >
                <Camera size={18} />
                <span>Import Photo</span>
              </button>
            </div>
          )}

          {/* Saved web page tab content */}
          {activeTab === 'page' && (
            <div className="tab-content">
              <p className="tab-hint">
                Save the recipe page in your browser and choose that file. Nothing in the file is run or shown; only the recipe is read from it.
              </p>

              <label
                className={`file-dropzone card page-drop ${dragging ? 'dragging' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); void readPageFile(e.dataTransfer.files?.[0]); }}
              >
                <FileText size={36} color="var(--accent-primary)" />
                <span className="dropzone-title">{page ? page.name : 'Choose a saved web page'}</span>
                <span className="dropzone-sub">
                  {page ? `Ready${page.data.sourceUrl ? ` · ${page.data.sourceUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 50)}` : ''}. Click to choose another.` : '.html, .htm, .mhtml or .mht. Click or drop here'}
                </span>
                <input
                  type="file"
                  accept=".html,.htm,.mhtml,.mht,text/html"
                  className="file-input-hidden"
                  onChange={(e) => { void readPageFile(e.target.files?.[0]); e.target.value = ''; }}
                />
              </label>

              <button type="button" disabled={!page} onClick={handlePageSubmit} className="btn btn-primary w-full">
                <Sparkles size={18} />
                <span>Import Saved Page</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="error-box card">
              <p>{errorMsg}</p>
            </div>
          )}

          {activeTab === 'page' && (
              <div className="save-steps">
                <strong>How to save a page</strong>
                {DEVICE_ORDER[device].map((d) => (
                  <div key={d} className="save-steps-group">
                    <span className="save-steps-title">{SAVE_STEPS[d].title}{d === device ? ' (this device)' : ''}</span>
                    <ol>{SAVE_STEPS[d].steps.map((st) => <li key={st}>{st}</li>)}</ol>
                  </div>
                ))}
              </div>
          )}
        </div>
      </div>

      <style>{`
        .import-modal {
          max-width: 660px;
        }
        .import-modal-title {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        .import-tabs {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 0.35rem;
          margin-bottom: 1.25rem;
          background: var(--bg-primary);
          padding: 0.35rem;
          border-radius: var(--radius-md);
          border: 1px solid var(--border-color);
        }
        .import-tab:last-child { grid-column: 1 / -1; }
        .import-tab {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.4rem;
          min-height: 44px;
          min-width: 0;
          padding: 0.5rem 0.6rem;
          border: 1px solid transparent;
          background: none;
          color: var(--text-muted);
          font-family: var(--font-heading);
          font-weight: 600;
          font-size: 0.88rem;
          border-radius: var(--radius-sm);
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .import-tab svg { flex: none; width: 18px; height: 18px; }
        .import-tab span { min-width: 0; }
        .import-tab.active {
          background: var(--bg-card);
          color: var(--accent-primary);
          border-color: var(--accent-primary);
          box-shadow: var(--shadow-sm);
        }
        @media (min-width: 640px) {
          .import-tabs { grid-template-columns: repeat(5, minmax(0, auto)); }
          .import-tab:last-child { grid-column: auto; }
        }
        .page-drop { display: flex; flex-direction: column; align-items: center; gap: 0.4rem; overflow-wrap: anywhere; }
        .page-drop.dragging { border-color: var(--accent-primary); background: var(--badge-bg); }
        .save-steps { margin-top: 1.25rem; display: flex; flex-direction: column; gap: 0.6rem; font-size: 0.85rem; color: var(--text-muted); }
        .save-steps strong { color: var(--text-main); }
        .save-steps-title { font-weight: 600; color: var(--text-main); }
        .save-steps ol { margin: 0.25rem 0 0; padding-left: 1.2rem; display: flex; flex-direction: column; gap: 0.25rem; }
        .tab-content {
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
        }
        .tab-hint {
          font-size: 0.88rem;
          color: var(--text-muted);
        }
        .paste-area {
          min-height: 160px;
        }
        .sample-urls {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 0.8rem;
        }
        .sample-label {
          color: var(--text-dim);
        }
        .sample-btn {
          background: var(--badge-bg);
          color: var(--accent-primary);
          border: 1px solid var(--border-color);
          padding: 0.25rem 0.6rem;
          border-radius: var(--radius-full);
          cursor: pointer;
          font-size: 0.8rem;
        }
        .file-dropzone {
          border: 2px dashed var(--border-color);
          padding: 2rem 1.5rem;
          text-align: center;
          cursor: pointer;
          position: relative;
        }
        .photo-choices { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
        .photo-choice { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.4rem; min-height: 150px; padding: 1.25rem 0.75rem; font: inherit; color: inherit; background: var(--bg-card); }
        .photo-choice:hover { border-color: var(--accent-primary); }
        .file-input-hidden {
          position: absolute;
          inset: 0;
          opacity: 0;
          cursor: pointer;
        }
        .dropzone-label {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.5rem;
        }
        .dropzone-title {
          font-weight: 700;
          color: var(--text-main);
        }
        .dropzone-sub {
          font-size: 0.8rem;
          color: var(--text-dim);
        }
        .image-preview-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.75rem;
        }
        .uploaded-preview {
          max-height: 200px;
          border-radius: var(--radius-md);
          object-fit: cover;
        }
        .w-full {
          width: 100%;
        }
        .loading-box {
          padding: 2rem;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.75rem;
          text-align: center;
        }
        .spin-icon {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .progress-bar {
          width: 100%;
          height: 6px;
          background: var(--bg-input);
          border-radius: var(--radius-full);
          overflow: hidden;
        }
        .progress-fill {
          height: 100%;
          background: var(--accent-gradient);
          transition: width 0.3s ease;
        }
        .error-box {
          padding: 0.85rem 1rem;
          background: rgba(239, 68, 68, 0.15);
          border: 1px solid rgba(239, 68, 68, 0.3);
          color: #ef4444;
          border-radius: var(--radius-md);
          font-size: 0.9rem;
          margin-top: 1rem;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .switch-tab-btn {
          align-self: flex-start;
        }
        .parsed-preview-box {
          padding: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .preview-header {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          color: #10b981;
        }
        .preview-title-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .preview-sections {
          margin-top: 0.75rem;
          font-size: 0.85rem;
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
        }
        .preview-sec-item {
          background: var(--bg-primary);
          padding: 0.5rem 0.75rem;
          border-radius: var(--radius-sm);
        }
        .preview-steps {
          margin-top: 0.75rem;
          font-size: 0.85rem;
        }
        .preview-steps-list {
          padding-left: 1.2rem;
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
          margin-top: 0.35rem;
        }
        .more-steps {
          font-style: italic;
          color: var(--text-dim);
          list-style: none;
        }
        .preview-actions {
          display: flex;
          justify-content: flex-end;
          gap: 0.75rem;
        }
      `}</style>
    </div>
  );
};
