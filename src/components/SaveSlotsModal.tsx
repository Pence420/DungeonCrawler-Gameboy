import React, { useState } from 'react';
import { Check, Copy, Link2, Save, Trash2, Upload, X } from 'lucide-react';
import { RunSaveSlotMeta } from '../game/types';

interface SaveSlotsModalProps {
  open: boolean;
  onClose: () => void;
  lang: 'id' | 'en';
  canSaveCurrent: boolean;
  slots: RunSaveSlotMeta[];
  onSaveSlot: (slotIndex: number, name: string) => void;
  onLoadSlot: (slotId: string) => void;
  onDeleteSlot: (slotId: string) => void;
  linkCode: string;
  onImportLinkCode: (code: string) => boolean;
}

export const SaveSlotsModal: React.FC<SaveSlotsModalProps> = ({
  open,
  onClose,
  lang,
  canSaveCurrent,
  slots,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  linkCode,
  onImportLinkCode,
}) => {
  const [slotNames, setSlotNames] = useState<[string, string, string]>(['', '', '']);
  const [copied, setCopied] = useState(false);
  const [pasteCode, setPasteCode] = useState('');
  const [importError, setImportError] = useState(false);

  if (!open) return null;
  const isId = lang === 'id';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(linkCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = linkCode;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        setCopied(ok);
        if (ok) window.setTimeout(() => setCopied(false), 1600);
      } catch {
        setCopied(false);
      }
    }
  };

  const handleImport = () => {
    const ok = onImportLinkCode(pasteCode);
    if (ok) {
      setImportError(false);
      setPasteCode('');
      onClose();
    } else {
      setImportError(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] rounded-xl border border-white/15 bg-[#18191e] text-[#f1f0ea] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Save className="h-4 w-4 text-[#a9c995]" />
            <div>
              <h2 className="font-pixel text-[11px] tracking-wide">
                {isId ? 'SAVE & LINK' : 'SAVE & LINK'}
              </h2>
              <p className="text-[11px] text-[#9b9aa3]">
                {isId ? '3 slot simpanan bernama & kode berbagi run' : '3 named save slots & run share code'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saves"
            className="rounded-md p-1 text-[#9b9aa3] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70dvh] overflow-y-auto p-5 space-y-5">
          {/* 3 Named Save Slots */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-medium text-[#8b8a93]">
              {isId ? 'Slot Simpanan' : 'Save Slots'}
            </div>
            {[0, 1, 2].map((idx) => {
              const id = `slot_${idx}`;
              const existing = slots.find((s) => s.id === id);
              return (
                <div
                  key={id}
                  className="rounded-lg border border-white/10 bg-white/[0.03] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[#f2f1ec]">
                        {existing ? existing.name : `${isId ? 'Slot kosong' : 'Empty slot'} #${idx + 1}`}
                      </div>
                      {existing ? (
                        <div className="mt-0.5 font-mono-num text-[10px] text-[#8b8a93]">
                          {existing.floorName} · {existing.heroClass.toUpperCase()} · HP {existing.hp}/{existing.maxHp} · {existing.score}
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[10px] text-[#6d6c75]">
                          {isId ? 'Belum ada run tersimpan' : 'No saved run yet'}
                        </div>
                      )}
                    </div>
                    {existing && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSlot(existing.id);
                            onClose();
                          }}
                          className="rounded-md bg-white/12 px-2.5 py-1 text-[11px] font-medium text-[#f2f1ec] hover:bg-white/20 cursor-pointer"
                        >
                          {isId ? 'Muat' : 'Load'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSlot(existing.id)}
                          aria-label="Delete slot"
                          className="rounded-md bg-white/[0.05] p-1.5 text-[#9b9aa3] hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {canSaveCurrent && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={18}
                        value={slotNames[idx]}
                        onChange={(e) => {
                          const next: [string, string, string] = [...slotNames];
                          next[idx] = e.target.value;
                          setSlotNames(next);
                        }}
                        placeholder={isId ? `Nama slot #${idx + 1}...` : `Slot #${idx + 1} name...`}
                        className="flex-1 min-w-0 rounded-md border border-white/10 bg-black/30 px-2.5 py-1 text-[11px] text-[#f2f1ec] placeholder:text-[#66656f] focus:border-white/35 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onSaveSlot(idx, slotNames[idx]);
                          const next: [string, string, string] = [...slotNames];
                          next[idx] = '';
                          setSlotNames(next);
                        }}
                        className="whitespace-nowrap rounded-md bg-[#a9c995] px-2.5 py-1 text-[11px] font-semibold text-[#151813] hover:bg-[#bddaa9] cursor-pointer"
                      >
                        {isId ? 'Simpan' : 'Save'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {!canSaveCurrent && (
              <p className="text-[11px] text-[#787780]">
                {isId
                  ? 'Mulai run terlebih dahulu untuk menyimpan progres ke slot.'
                  : 'Start a run first to save mid-run progress into a slot.'}
              </p>
            )}
          </div>

          {/* Link-Code Share */}
          <div className="border-t border-white/10 pt-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8b8a93]">
              <Link2 className="h-3.5 w-3.5" />
              <span>{isId ? 'Link-Code Berbagi Run' : 'Run Link-Code Share'}</span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-md border border-white/10 bg-black/35 px-2.5 py-1.5 font-mono-num text-[11px] text-[#e0b86b]">
                {linkCode}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-[#f2f1ec] hover:bg-white/18 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? (isId ? 'Tersalin' : 'Copied') : (isId ? 'Salin' : 'Copy')}</span>
              </button>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={pasteCode}
                onChange={(e) => {
                  setPasteCode(e.target.value);
                  setImportError(false);
                }}
                placeholder="MCX-STORY1-N-none-knight-0"
                className="flex-1 min-w-0 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 font-mono-num text-[11px] text-[#f2f1ec] placeholder:text-[#66656f] focus:border-white/35 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleImport}
                className="flex items-center gap-1 rounded-md bg-white/12 px-2.5 py-1.5 text-[11px] font-medium text-[#f2f1ec] hover:bg-white/20 cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{isId ? 'Main' : 'Load'}</span>
              </button>
            </div>
            {importError && (
              <p className="text-[11px] text-red-400">
                {isId ? 'Format link-code tidak valid (harus diawali MCX-).' : 'Invalid link-code format (must start with MCX-).'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
