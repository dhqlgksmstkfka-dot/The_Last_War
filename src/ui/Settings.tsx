import { useState } from 'react';
import { Modal } from './controls.tsx';
import { isDark, saveDark } from './theme.ts';

export function Settings() {
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(isDark);
  return (
    <>
      <button className="settings-button" onClick={() => setOpen(true)}>⚙ 설정</button>
      {open && (
        <div className="settings">
          <Modal title="설정">
            <label className="check">
              <input type="checkbox" checked={dark}
                onChange={(e) => { setDark(e.target.checked); saveDark(e.target.checked); }} />
              다크 모드
            </label>
            <button autoFocus onClick={() => setOpen(false)}>닫기</button>
          </Modal>
        </div>
      )}
    </>
  );
}
