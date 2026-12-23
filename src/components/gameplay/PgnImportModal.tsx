import React, { useRef, useState } from 'react';
import { AlertCircle, Upload, X } from 'lucide-react';
import { importPgn, type PgnImportResult } from '@/src/engines/chess/pgnService';

interface PgnImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (result: PgnImportResult) => void;
}

export function PgnImportModal({ open, onClose, onImport }: PgnImportModalProps) {
  const [pgnText, setPgnText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleValidateAndImport = (raw: string) => {
    const parsed = importPgn(raw);
    if (!parsed.success) {
      setError(parsed.error || 'Could not parse the provided PGN.');
      return;
    }
    setError(null);
    setPgnText('');
    onImport(parsed);
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setPgnText(content);
      setError(null);
    } catch {
      setError('Unable to read the selected PGN file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pgn-import-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl overflow-hidden animate-academy-in">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h2 id="pgn-import-title" className="text-sm font-semibold text-[var(--text-primary)]">
            Import PGN Game
          </h2>
          <button
            type="button"
            onClick={() => {
              setError(null);
              onClose();
            }}
            aria-label="Close PGN import dialog"
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Paste standard PGN notation or upload a <span className="font-mono-tabular">.pgn</span> file. Moves are validated strictly through chess.js and loaded into your board for inspection or continuation.
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Upload .pgn File
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pgn,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <textarea
            value={pgnText}
            onChange={(e) => {
              setPgnText(e.target.value);
              if (error) setError(null);
            }}
            rows={7}
            placeholder={'[Event "Study Game"]\n[White "White"]\n[Black "Black"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'}
            className="w-full p-3 rounded-md text-xs font-mono-tabular bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] resize-y"
          />

          {error && (
            <div className="p-3 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] flex items-start gap-2 text-xs text-[var(--text-primary)]">
              <AlertCircle className="w-4 h-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setError(null);
                onClose();
              }}
              className="px-3.5 py-2 rounded-md text-xs font-medium border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleValidateAndImport(pgnText)}
              className="px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
            >
              Import Game
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
