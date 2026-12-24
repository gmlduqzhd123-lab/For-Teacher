// 교직백서 1000 — 앱 동작 코드 5/8: 시간표·생기부 도우미·상담 기록장·출결 증빙
// 고전 스크립트 8개를 index.html에서 순서대로 불러옵니다 (전역 함수·변수를 함께 씀). 빌드 과정 없음.
        // ====================================================
        // 개인 기록 잠금 (보호 저장소): 상담 기록·상담 일정·생기부 초안·출결 증빙을 비밀번호로 암호화해 IndexedDB에 저장
        // docs/DATA_CONTRACT.md M01–M05: 암호화 사본을 다시 읽어 검증한 뒤에만 평문을 지우고, 단계를 저장해 중단돼도 이어서 진행
        // ====================================================
        var Vault = {
            BASE: ['counsel_records', 'counsel_schedule_opts', 'record_drafts', 'attendance_evidence'],
            EXTRA: ['class_names', 'seat_opts', 'seat_result', 'ask_notes'], // 넓게 잠그기(선택): 학급 명단·자리 배치·물어볼 것 노트
            KEYS: ['counsel_records', 'counsel_schedule_opts', 'record_drafts', 'attendance_evidence'],
            wide: false,
            setKeys(wide) { this.wide = !!wide; this.KEYS = wide ? [...this.BASE, ...this.EXTRA] : [...this.BASE]; },
            namesLocked() { return this.state === 'locked' && this.wide; }, // 학급 명단을 읽을 수 없는 상태 (이름 가리기도 안 됨)
            DB_NAME: 'gb1000-vault', ITERATIONS: 250000, IDLE_MS: 15 * 60 * 1000,
            state: 'off', // off | locked | unlocked | unavailable
            stage: null, db: null, key: null, cache: {}, pending: Promise.resolve(), failed: false,
            lockHandle: null, channel: null, idleTimer: null,
            protects(k) { return (this.state === 'locked' || this.state === 'unlocked') && this.KEYS.includes(k); },
            isLocked() { return this.state === 'locked'; },
            get(k, def) {
                if (this.state !== 'unlocked' || !Object.prototype.hasOwnProperty.call(this.cache, k)) return def;
                return JSON.parse(JSON.stringify(this.cache[k]));
            },
            set(k, v) {
                if (this.state !== 'unlocked') { showToast('개인 기록 잠금을 먼저 풀어 주세요.', 'error'); return false; }
                const serialized = JSON.stringify(v);
                if (typeof serialized !== 'string') return false;
                this.cache[k] = JSON.parse(serialized);
                this.touch();
                this.pending = this.pending.then(() => this.writeItem(k, serialized)).then(() => { if (this.failed) { this.failed = false; showToast('개인 기록을 다시 저장했습니다.'); } }).catch(() => {
                    this.failed = true;
                    showToast('개인 기록을 암호화해 저장하지 못했습니다. 화면을 닫지 말고 다시 시도해 주세요.', 'error');
                });
                return true;
            },
            presentKeys() { return this.state === 'unlocked' ? this.KEYS.filter(k => Object.prototype.hasOwnProperty.call(this.cache, k)) : []; },
            // ---- IndexedDB ----
            open() {
                return new Promise((resolve, reject) => {
                    if (!('indexedDB' in window)) { reject(new Error('no-idb')); return; }
                    const req = indexedDB.open(this.DB_NAME, 1);
                    req.onupgradeneeded = () => { const db = req.result; ['meta', 'items', 'snapshots'].forEach(name => { if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' }); }); };
                    req.onsuccess = () => {
                        const db = req.result;
                        // 다른 탭이 보호를 끄거나 초기화하면 연결을 닫아 삭제가 막히지 않게 함
                        db.onversionchange = () => {
                            db.close(); if (this.db === db) this.db = null;
                            this.key = null; this.cache = {}; clearTimeout(this.idleTimer); this.releaseEditLock();
                            this.state = 'off'; this.stage = null; this.setKeys(false);
                            setTimeout(() => this.open().then(fresh => { this.db = fresh; }).catch(() => { this.state = 'unavailable'; }), 300);
                            this.refreshView();
                        };
                        resolve(db);
                    };
                    req.onerror = () => reject(req.error);
                });
            },
            tx(store, mode, fn) {
                return new Promise((resolve, reject) => {
                    const t = this.db.transaction(store, mode); const os = t.objectStore(store); let result;
                    const r = fn(os); if (r) r.onsuccess = () => { result = r.result; };
                    t.oncomplete = () => resolve(result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error || new Error('abort'));
                });
            },
            getRec(store, id) { return this.tx(store, 'readonly', os => os.get(id)); },
            putRec(store, rec) { return this.tx(store, 'readwrite', os => os.put(rec)); },
            async encrypt(text) {
                const iv = crypto.getRandomValues(new Uint8Array(12));
                const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(text));
                return { iv: bufToB64(iv), data: bufToB64(data) };
            },
            async decrypt(env, key = this.key) { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(env.iv) }, key, b64ToBuf(env.data))); },
            async writeItem(k, serialized) {
                const prev = await this.getRec('items', k);
                const env = await this.encrypt(serialized);
                await this.putRec('items', { id: k, ...env, revision: (prev?.revision || 0) + 1, updatedAt: new Date().toISOString() });
            },
            async setStage(stage) { const meta = await this.getRec('meta', 'meta'); meta.stage = stage; meta.stageAt = new Date().toISOString(); await this.putRec('meta', meta); this.stage = stage; },
            // ---- 시작 ----
            async init() {
                try {
                    if (!window.crypto?.subtle) throw new Error('no-crypto');
                    this.db = await this.open();
                    const meta = await this.getRec('meta', 'meta');
                    this.state = meta ? 'locked' : 'off'; this.stage = meta?.stage || null; this.setKeys(meta?.wide);
                } catch (_) { this.state = 'unavailable'; }
                try {
                    this.channel = new BroadcastChannel('gb1000-vault');
                    this.channel.onmessage = ev => { if (ev.data === 'release' && this.state === 'unlocked') this.lock('다른 탭에서 개인 기록을 열어 이 탭은 잠갔습니다.'); };
                } catch (_) {}
                ['pointerdown', 'keydown'].forEach(type => window.addEventListener(type, () => this.touch(), { passive: true }));
                window.addEventListener('beforeunload', e => { if (this.failed) { e.preventDefault(); e.returnValue = ''; } });
            },
            refreshView() { if (['counsel', 'tools-record', 'mybox', 'attendance', ...(this.wide ? ['tools-class', 'home'] : [])].includes(router.current)) router.render(); },
            touch() {
                if (this.state !== 'unlocked') return;
                this.lastTouch = Date.now();
                clearTimeout(this.idleTimer);
                this.idleTimer = setTimeout(() => this.lock('15분 동안 사용하지 않아 개인 기록을 잠갔습니다.'), this.IDLE_MS);
            },
            // 한 번에 한 탭만 편집: Web Locks로 잡고, 다른 탭이 잡고 있으면 그 탭에 잠금 요청
            async acquireEditLock() {
                if (!navigator.locks) { this.channel?.postMessage('release'); return true; }
                const tryOnce = () => new Promise(resolve => {
                    navigator.locks.request('gb1000-vault-edit', { ifAvailable: true }, lock => {
                        if (!lock) { resolve(false); return; }
                        resolve(true);
                        return new Promise(release => { this.lockHandle = release; });
                    });
                });
                if (await tryOnce()) return true;
                this.channel?.postMessage('release');
                for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 300)); if (await tryOnce()) return true; }
                return false;
            },
            releaseEditLock() { if (this.lockHandle) { this.lockHandle(); this.lockHandle = null; } },
            async unlock(pw) {
                if (this.state !== 'locked') return false;
                const meta = await this.getRec('meta', 'meta');
                let key;
                try { key = await deriveKey(pw, b64ToBuf(meta.salt), meta.iterations); if (await this.decrypt(meta.check, key) !== 'gb1000-vault') throw new Error('bad'); }
                catch (_) { return 'wrong'; }
                if (!(await this.acquireEditLock())) return 'busy';
                this.key = key; this.cache = {};
                for (const k of this.KEYS) { const rec = await this.getRec('items', k); if (rec) this.cache[k] = JSON.parse(await this.decrypt(rec)); }
                this.state = 'unlocked'; this.touch();
                if (meta.stage !== 'complete') { // 중단된 보호 작업 이어서
                    try { await this.migrate(); } catch (_) { showToast('남은 보호 작업을 마치지 못했습니다. 기록은 그대로 있으며 다음에 잠금을 풀 때 다시 시도합니다.', 'error'); }
                }
                return true;
            },
            async lock(message) {
                if (this.state !== 'unlocked') return;
                if (typeof saveRecordDraftNow === 'function' && router.current === 'tools-record') saveRecordDraftNow();
                let settled; do { settled = this.pending; await settled.catch(() => {}); } while (settled !== this.pending); // 기다리는 동안 들어온 저장까지 마친 뒤 잠금
                if (this.state !== 'unlocked') return;
                this.key = null; this.cache = {}; this.state = 'locked'; clearTimeout(this.idleTimer);
                this.releaseEditLock();
                if (message) showToast(message, 'info');
                this.refreshView();
            },
            // ---- 켜기 / 이전 (M01–M05) ----
            rawLocal(k) { const out = {}; [Storage.PREFIX, Storage.LEGACY].forEach(p => { const v = localStorage.getItem(p + k); if (v !== null) out[p + k] = v; }); return out; },
            readPlain(k) {
                const pick = raw => { try { return { ok: true, value: JSON.parse(raw) }; } catch (_) { return { ok: false }; } };
                const cur = localStorage.getItem(Storage.PREFIX + k), leg = localStorage.getItem(Storage.LEGACY + k);
                if (cur !== null) { const r = pick(cur); if (r.ok) return r; }
                if (leg !== null) { const r = pick(leg); if (r.ok) return r; }
                return { ok: false, missing: cur === null && leg === null };
            },
            async enable(pw, wide = false) {
                if (this.state !== 'off') return false;
                const salt = crypto.getRandomValues(new Uint8Array(16));
                this.key = await deriveKey(pw, salt, this.ITERATIONS);
                if (!(await this.acquireEditLock())) { this.key = null; return 'busy'; }
                const check = await this.encrypt('gb1000-vault');
                await this.putRec('meta', { id: 'meta', v: 1, kdf: 'PBKDF2-SHA256', iterations: this.ITERATIONS, salt: bufToB64(salt), check, stage: 'detected', wide: !!wide, createdAt: new Date().toISOString() });
                this.setKeys(wide); this.cache = {}; this.state = 'unlocked'; this.touch();
                await this.migrate();
                return true;
            },
            // 평문 원본(손상된 값 포함)을 암호화 스냅숏에 더하고 다시 읽어 확인. 같은 키의 다른 값은 시각을 붙여 함께 보관
            async snapshotRaw() {
                const raw = {}; this.KEYS.forEach(k => Object.assign(raw, this.rawLocal(k)));
                const prev = await this.getRec('snapshots', 'legacy-raw');
                const merged = prev ? JSON.parse(await this.decrypt(prev)) : {};
                const stamp = new Date().toISOString();
                for (const [full, value] of Object.entries(raw)) {
                    if (merged[full] === undefined) merged[full] = value;
                    else if (merged[full] !== value && !Object.values(merged).includes(value)) merged[`${full}@${stamp}`] = value;
                }
                if (prev && !Object.keys(raw).length) return raw;
                await this.putRec('snapshots', { id: 'legacy-raw', ...(await this.encrypt(JSON.stringify(merged))), takenAt: stamp });
                const check = JSON.parse(await this.decrypt(await this.getRec('snapshots', 'legacy-raw')));
                for (const value of Object.values(raw)) if (!Object.values(check).includes(value)) throw new Error('verify snapshot');
                return raw;
            },
            async migrate() {
                const meta = await this.getRec('meta', 'meta'); let stage = meta.stage;
                if (stage === 'detected' || stage === 'snapshotted' || stage === 'converted' || stage === 'verified') {
                    // 1) 원본(두 접두어, 손상된 값 포함) 암호화 스냅숏
                    await this.snapshotRaw();
                    await this.setStage('snapshotted');
                    // 2) 변환: 평문이 남아 있는 키만 (보호 저장소에 이미 있는 값은 그대로)
                    const plain = {};
                    for (const k of this.KEYS) { const r = this.readPlain(k); if (r.ok && !Object.prototype.hasOwnProperty.call(this.cache, k)) plain[k] = r.value; }
                    for (const [k, v] of Object.entries(plain)) { this.cache[k] = v; await this.writeItem(k, JSON.stringify(v)); }
                    await this.setStage('converted');
                    // 3) 검증: 다시 읽어 복호화한 값과 스냅숏 바이트 비교
                    for (const [k, v] of Object.entries(plain)) {
                        const rec = await this.getRec('items', k);
                        if (!rec || await this.decrypt(rec) !== JSON.stringify(v)) throw new Error(`verify ${k}`);
                    }
                    await this.setStage('verified');
                    stage = 'verified';
                }
                if (stage === 'verified' || stage === 'cleanupPending') {
                    // 4) 정리: 검증된 키의 평문만 두 접두어에서 삭제하고 삭제를 확인 (지우기 직전 남은 평문도 스냅숏에 보관)
                    await this.setStage('cleanupPending');
                    await this.snapshotRaw();
                    const leftover = [];
                    for (const k of this.KEYS) {
                        const r = this.readPlain(k);
                        if (r.missing) continue;
                        if (r.ok && !Object.prototype.hasOwnProperty.call(this.cache, k)) { leftover.push(k); continue; } // 검증 전 값은 지우지 않음
                        [Storage.PREFIX, Storage.LEGACY].forEach(p => { try { localStorage.removeItem(p + k); } catch (_) {} });
                        if (Object.keys(this.rawLocal(k)).length) leftover.push(k);
                    }
                    if (leftover.length) { showToast('일부 평문 기록을 지우지 못했습니다. 다음에 잠금을 풀 때 다시 시도합니다.', 'error'); return false; }
                    await this.setStage('complete');
                }
                return true;
            },
            // 넓게 잠그기 켜기: 처음 켤 때와 같은 순서(스냅숏 → 암호화 → 검증 → 평문 삭제)로 추가 항목을 옮김
            // 끄기: 추가 항목만 평문으로 되돌리고 확인한 뒤 보호 저장소에서 지움
            async setWide(on) {
                if (this.state !== 'unlocked' || !!on === this.wide) return false;
                await this.pending.catch(() => {});
                const meta = await this.getRec('meta', 'meta');
                if (on) {
                    if (meta.stage !== 'complete') return false; // 앞선 보호 작업부터 마쳐야 함
                    meta.wide = true; meta.stage = 'detected'; await this.putRec('meta', meta); this.stage = 'detected'; this.setKeys(true);
                    try { return await this.migrate(); } catch (err) {
                        // 평문을 지우기 전에 실패하면 켜기 전으로 되돌림 (명단이 비어 보이지 않게)
                        if (['detected', 'snapshotted', 'converted', 'verified'].includes(this.stage)) {
                            meta.wide = false; meta.stage = 'complete'; await this.putRec('meta', meta); this.stage = 'complete'; this.setKeys(false);
                            for (const k of this.EXTRA) { delete this.cache[k]; await this.tx('items', 'readwrite', os => os.delete(k)); }
                        }
                        throw err;
                    }
                }
                const back = this.EXTRA.filter(k => Object.prototype.hasOwnProperty.call(this.cache, k));
                for (const k of back) localStorage.setItem(Storage.PREFIX + k, JSON.stringify(this.cache[k]));
                for (const k of back) if (localStorage.getItem(Storage.PREFIX + k) !== JSON.stringify(this.cache[k])) throw new Error('restore');
                meta.wide = false; await this.putRec('meta', meta); this.setKeys(false);
                for (const k of this.EXTRA) { delete this.cache[k]; await this.tx('items', 'readwrite', os => os.delete(k)); }
                return true;
            },
            // 끄기: 복호화한 기록을 원래 위치로 되돌리고 확인한 뒤 보호 저장소 삭제
            async disable() {
                if (this.state !== 'unlocked') return false;
                await this.pending.catch(() => {});
                for (const k of this.KEYS) if (Object.prototype.hasOwnProperty.call(this.cache, k)) localStorage.setItem(Storage.PREFIX + k, JSON.stringify(this.cache[k]));
                for (const k of this.KEYS) if (Object.prototype.hasOwnProperty.call(this.cache, k) && localStorage.getItem(Storage.PREFIX + k) !== JSON.stringify(this.cache[k])) throw new Error('restore');
                // 변환하지 못한(손상된) 원본은 스냅숏에서 원래 키로 되돌려 보존
                const snap = await this.getRec('snapshots', 'legacy-raw');
                if (snap) {
                    const raw = JSON.parse(await this.decrypt(snap));
                    for (const [full, value] of Object.entries(raw)) {
                        if (full.includes('@')) continue;
                        const k = full.startsWith(Storage.PREFIX) ? full.slice(Storage.PREFIX.length) : full.slice(Storage.LEGACY.length);
                        if (!Object.prototype.hasOwnProperty.call(this.cache, k) && localStorage.getItem(full) === null) localStorage.setItem(full, value);
                    }
                }
                await this.destroy();
                return true;
            },
            async destroy() {
                this.key = null; this.cache = {}; clearTimeout(this.idleTimer); this.releaseEditLock();
                try { this.db?.close(); } catch (_) {}
                await new Promise(resolve => { const req = indexedDB.deleteDatabase(this.DB_NAME); req.onsuccess = req.onerror = req.onblocked = () => resolve(); });
                this.db = null; this.state = 'off'; this.stage = null; this.setKeys(false);
                try { this.db = await this.open(); } catch (_) { this.state = 'unavailable'; }
            }
        };
        function vaultLockHTML(where) {
            return `
                <div class="max-w-md mx-auto mt-6 p-6 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4 animate-fade-in">
                    <div class="flex items-center gap-3"><span class="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 flex items-center justify-center text-lg"><i class="fa-solid fa-lock"></i></span>
                    <div><h2 class="text-lg font-black text-slate-900 dark:text-white">개인 기록이 잠겨 있어요</h2><p class="text-xs text-slate-500 dark:text-slate-400">${where}은(는) 암호화되어 이 기기에 저장되어 있습니다.</p></div></div>
                    <label class="block text-xs font-bold text-slate-600 dark:text-slate-300">잠금 비밀번호<input id="vault-pw" type="password" autocomplete="current-password" class="mt-1 w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm" data-on-keydown="unlockVaultOnEnter(event)"></label>
                    <p id="vault-msg" class="text-xs text-rose-600 min-h-[1rem]" aria-live="polite"></p>
                    <button type="button" data-act="unlockVaultFromForm" class="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold">잠금 풀기</button>
                    <p class="text-[11px] text-slate-400 dark:text-slate-500">15분 동안 쓰지 않거나 화면을 새로 열면 다시 잠깁니다. 비밀번호를 잊으면 나의 교직함 › 개인 기록 잠금에서 보호 저장소를 초기화할 수 있지만, 잠긴 기록은 되살릴 수 없습니다.</p>
                </div>`;
        }
        // 학급 명단까지 잠겨 있을 때 학급 도구·물어볼 것 노트에 보이는 작은 잠금 풀기
        function namesLockHTML(what) {
            return `
                <form class="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800/50 space-y-2" data-on-submit="event.preventDefault(); unlockVaultFromForm()">
                    <p class="text-sm font-bold text-indigo-900 dark:text-indigo-100"><i class="fa-solid fa-lock mr-1.5" aria-hidden="true"></i>${escapeHTML(what)} 잠겨 있어요</p>
                    <div class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2"><label class="sr-only" for="vault-pw">잠금 비밀번호</label><input id="vault-pw" type="password" autocomplete="current-password" placeholder="잠금 비밀번호" class="w-full min-w-0 min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"><button type="submit" class="min-h-[44px] px-4 rounded-xl bg-indigo-600 text-white text-sm font-bold">잠금 풀기</button></div>
                    <p id="vault-msg" class="text-xs text-rose-700 dark:text-rose-300" aria-live="polite"></p>
                </form>`;
        }
        async function toggleVaultWide(on) {
            if (on && !confirm('학급 명단, 자리 배치, 물어볼 것 노트도 잠글까요? 잠금을 풀기 전에는 발표자 뽑기와 자리 배치를 쓸 수 없어요.')) { router.render(); return; }
            try {
                const ok = await Vault.setWide(on);
                showToast(ok ? (on ? '학급 명단과 노트까지 잠갔어요.' : '학급 명단과 노트는 잠그지 않아요. 내용은 그대로예요.') : '아직 바꾸지 못했어요. 잠금을 다시 풀고 시도해 주세요.', ok ? 'success' : 'error');
            } catch (_) { showToast('바꾸지 못했어요. 기존 내용은 그대로 있어요.', 'error'); }
            router.render();
        }
        async function unlockVaultFromForm() {
            const pw = document.getElementById('vault-pw')?.value || ''; const msg = document.getElementById('vault-msg');
            if (!pw) { if (msg) msg.textContent = '비밀번호를 입력해 주세요.'; return; }
            if (msg) { msg.className = 'text-xs text-slate-500 min-h-[1rem]'; msg.textContent = '확인 중…'; }
            const r = await Vault.unlock(pw).catch(() => 'error');
            if (r === true) { showToast('개인 기록 잠금을 풀었습니다.'); router.render(); if (presentKind) openPresent(presentKind); return; }
            if (msg) { msg.className = 'text-xs text-rose-600 min-h-[1rem]'; msg.textContent = r === 'wrong' ? '비밀번호가 맞지 않습니다.' : r === 'busy' ? '다른 탭에서 쓰는 중입니다. 그 탭을 닫거나 잠근 뒤 다시 시도해 주세요.' : '잠금을 풀지 못했습니다. 다시 시도해 주세요.'; }
        }
        async function enableVaultFromForm() {
            const pw = document.getElementById('vault-new-pw')?.value || ''; const pw2 = document.getElementById('vault-new-pw2')?.value || '';
            if (pw.length < 8) { showToast('비밀번호를 8자 이상으로 정해 주세요.', 'error'); return; }
            if (pw !== pw2) { showToast('두 비밀번호가 다릅니다.', 'error'); return; }
            if (!confirm('비밀번호를 잊으면 잠긴 기록을 되살릴 수 없습니다. 먼저 통합 암호화 백업을 받아 두셨나요? 계속할까요?')) return;
            try {
                const r = await Vault.enable(pw, !!document.getElementById('vault-new-wide')?.checked);
                if (r === 'busy') { showToast('다른 탭에서 쓰는 중입니다. 다른 탭을 닫고 다시 시도해 주세요.', 'error'); return; }
                showToast(Vault.stage === 'complete' ? '개인 기록을 암호화해 보호했습니다.' : '암호화는 끝났지만 일부 정리가 남았습니다. 다음에 잠금을 풀 때 이어서 합니다.', Vault.stage === 'complete' ? 'success' : 'error');
            } catch (_) { showToast('보호 작업을 마치지 못했습니다. 기존 기록은 그대로 있습니다. 다시 시도해 주세요.', 'error'); }
            router.render();
        }
        async function disableVaultFromUi() {
            if (!confirm('보호를 끄면 상담 기록·생기부 초안이 다시 암호화 없이 이 브라우저에 저장됩니다. 계속할까요?')) return;
            try { await Vault.disable(); showToast('보호를 껐습니다. 기록은 그대로 남아 있습니다.'); } catch (_) { showToast('보호를 끄지 못했습니다. 기록은 보호 저장소에 그대로 있습니다.', 'error'); }
            router.render();
        }
        async function resetVaultFromUi() {
            if (!confirm('비밀번호를 잊은 경우에만 쓰세요. 잠긴 상담 기록과 생기부 초안(함께 잠근 학급 명단·노트도)이 모두 영구 삭제됩니다. 정말 초기화할까요?')) return;
            if (prompt('확인을 위해 "초기화"라고 입력해 주세요.') !== '초기화') return;
            await Vault.destroy(); showToast('보호 저장소를 초기화했습니다.'); router.render();
        }
        function vaultCardHTML(card) {
            const st = Vault.state;
            const field = 'w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm mt-1';
            return `
                    <div id="vault-card" class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-lock text-indigo-500"></i> 개인 기록 잠금</h3>
                            <span class="text-xs font-bold px-2.5 py-1 rounded-lg ${st === 'unlocked' ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300' : st === 'locked' ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">${st === 'unlocked' ? '보호 중 · 열림' : st === 'locked' ? '보호 중 · 잠김' : st === 'unavailable' ? '이 브라우저에서 사용 불가' : '꺼짐'}</span>
                        </div>
                        <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">상담 기록, 상담주간 일정(학생·학부모 이름), 생기부 초안, 출결 증빙을 비밀번호로 암호화해 저장합니다. 암호화 사본을 다시 읽어 확인한 다음에만 암호화되지 않은 원래 기록을 지웁니다. 잠긴 동안에는 두 도구를 열 때 비밀번호가 필요하고, 일반 백업에는 이 기록이 들어가지 않습니다(통합 암호화 백업에는 포함).</p>
                        ${st === 'off' ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">새 비밀번호 (8자 이상)<input id="vault-new-pw" type="password" autocomplete="new-password" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">비밀번호 확인<input id="vault-new-pw2" type="password" autocomplete="new-password" class="${field}"></label>
                        </div>
                        <label class="flex items-start gap-2.5 min-h-[44px] text-sm text-slate-700 dark:text-slate-200 cursor-pointer"><input id="vault-new-wide" type="checkbox" class="w-5 h-5 mt-0.5 shrink-0 accent-indigo-600"><span><b>학급 명단·자리 배치·물어볼 것 노트도 잠그기</b><span class="block text-xs text-slate-600 dark:text-slate-300">여러 사람이 쓰는 교실 컴퓨터라면 켜세요. 잠금을 풀어야 발표자 뽑기와 자리 배치를 쓸 수 있어요.</span></span></label>
                        <button type="button" data-act="enableVaultFromForm" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">잠금 켜기</button>` : ''}
                        ${st === 'unlocked' ? `<label class="flex items-start gap-2.5 min-h-[44px] text-sm text-slate-700 dark:text-slate-200 cursor-pointer"><input type="checkbox" ${Vault.wide ? 'checked' : ''} data-on-change="toggleVaultWide(this.checked)" class="w-5 h-5 mt-0.5 shrink-0 accent-indigo-600"><span><b>학급 명단·자리 배치·물어볼 것 노트도 잠그기</b><span class="block text-xs text-slate-600 dark:text-slate-300">여러 사람이 쓰는 교실 컴퓨터라면 켜세요. 잠금을 풀어야 발표자 뽑기와 자리 배치를 쓸 수 있어요.</span></span></label>` : ''}
                        ${st === 'unlocked' ? `<div class="flex flex-wrap gap-2"><button type="button" data-on-click="Vault.lock('개인 기록을 잠갔습니다.')" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">지금 잠그기</button><button type="button" data-act="disableVaultFromUi" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">보호 끄기</button></div>` : ''}
                        ${st === 'locked' ? `<div class="flex flex-wrap gap-2"><button type="button" data-nav="counsel" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">잠금 풀러 가기</button><button type="button" data-act="resetVaultFromUi" class="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:underline">비밀번호를 잊었어요 (초기화)</button></div>` : ''}
                    </div>

`;
        }

        async function resetAllData() {
            if (!confirm('정말로 모든 기록을 지우시겠습니까? 복구할 수 없습니다.')) return;
            if (!Storage.clearAll()) return; // 같은 github.io 도메인의 다른 앱 자료는 건드리지 않음
            await Vault.destroy();
            aiSetKey('', false); // AI 문장 도우미 키도 함께 삭제
            window.location.hash = ''; window.location.reload();
        }

        // ====================================================
        // 공통 유틸 (날짜 · 파일 · 인쇄 · 소리 · 기본 정보)
        // ====================================================
        const WEEKDAYS = ['일','월','화','수','목','금','토'];
        function pad2(n) { return String(n).padStart(2, '0'); }
        function ymd(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
        function parseYMD(s) {
            if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(NaN);
            const [y, m, d] = s.split('-').map(Number);
            const dt = new Date(y, m - 1, d);
            return dt.getFullYear() === y && dt.getMonth() + 1 === m && dt.getDate() === d ? dt : new Date(NaN);
        }
        // 우리 학교 학사일정 (설정 > calendar). 입력한 날짜만 쓰고, 비어 있으면 표시하지 않음
        const SCHOOL_EVENTS = [
            { key: 'sem1Start', label: '1학기 개학' },
            { key: 'summerStart', label: '여름방학', input: '여름방학 첫날' },
            { key: 'sem2Start', label: '2학기 개학' },
            { key: 'winterStart', label: '겨울방학', input: '겨울방학 첫날' },
            { key: 'winterEnd', label: '겨울방학 뒤 개학', input: '겨울방학 뒤 개학 (있으면)' },
            { key: 'yearEnd', label: '종업식' }
        ];
        function schoolCalendar() { const c = getSettings().calendar; return c && typeof c === 'object' ? c : {}; }
        function nextSchoolEvent(now = new Date()) {
            const cal = schoolCalendar();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            return SCHOOL_EVENTS
                .map(ev => ({ ...ev, date: parseYMD(cal[ev.key] || '') }))
                .filter(ev => !isNaN(ev.date) && ev.date >= today)
                .map(ev => ({ ...ev, days: Math.round((ev.date - today) / 86400000) }))
                .sort((a, b) => a.days - b.days)[0] || null;
        }
        function saveSchoolCalendar(key, value) {
            if (!SCHOOL_EVENTS.some(ev => ev.key === key)) return;
            const cal = { ...schoolCalendar() };
            if (value && !isNaN(parseYMD(value))) cal[key] = value; else delete cal[key];
            if (saveSetting('calendar', cal)) showToast('학사일정을 저장했습니다.');
        }
        function koreanDate(d = new Date()) { return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.(${WEEKDAYS[d.getDay()]})`; }
        // 나이스 글자 수 기준: 한글 3바이트, 영문·숫자·공백 1바이트, 줄바꿈 2바이트
        function neisBytes(str) { let b = 0; for (const ch of String(str || '')) { if (ch === '\n') b += 2; else if (ch === '\r') continue; else b += ch.charCodeAt(0) > 127 ? 3 : 1; } return b; }

        function downloadFile(filename, content, mime) {
            const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
        }
        function printHTML(html) {
            const root = document.getElementById('print-root'); if (!root) return;
            root.innerHTML = html;
            const cleanup = () => { root.innerHTML = ''; window.removeEventListener('afterprint', cleanup); };
            window.addEventListener('afterprint', cleanup);
            setTimeout(() => window.print(), 80);
        }

        // 브라우저 인쇄(Ctrl+P): 전용 인쇄 내용이 없으면 지금 보는 화면 본문을 흰 바탕으로 인쇄 (메뉴·탭·바닥글 제외)
        let viewPrint = null;
        window.addEventListener('beforeprint', () => {
            const root = document.getElementById('print-root'), view = document.getElementById('app-view');
            if (!root || !view || root.innerHTML.trim()) return;
            const copy = view.cloneNode(true);
            copy.removeAttribute('id');
            copy.querySelectorAll('.app-footer, footer, .search-tools-menu, .update-banner, [hidden], script, input[type=file]').forEach(el => el.remove());
            copy.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
            const title = document.title.replace(/\s*\|.*$/, '');
            root.innerHTML = `<div class="view-print"><p class="view-print-head">${escapeHTML(title)} · 교직백서 1000 · ${ymd(new Date())}</p></div>`;
            root.firstElementChild.appendChild(copy);
            viewPrint = { wasDark: document.documentElement.classList.contains('dark') };
            document.documentElement.classList.remove('dark');
        });
        window.addEventListener('afterprint', () => {
            if (!viewPrint) return;
            const root = document.getElementById('print-root'); if (root) root.innerHTML = '';
            if (viewPrint.wasDark) document.documentElement.classList.add('dark');
            viewPrint = null;
        });

        function getSettings() { return { schoolName: '', teacherName: '', className: '', ...Storage.get('settings', {}) }; }
        function saveSetting(k, v) { const s = getSettings(); s[k] = v; return Storage.set('settings', s); }

        let audioCtx = null;
        function unlockAudio() { try { if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); } if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {} }
        function beep(times = 3, freq = 880) {
            unlockAudio(); if (!audioCtx) return;
            try {
                for (let i = 0; i < times; i++) {
                    const t = audioCtx.currentTime + i * 0.45; const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
                    o.type = 'sine'; o.frequency.value = freq;
                    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
                    o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.4);
                }
            } catch (e) {}
        }
        document.addEventListener('pointerdown', unlockAudio, { once: true });

        // ====================================================
        // 3. 시간표·종 알림
        // ====================================================
        const TT_DAYS = ['월','화','수','목','금'];
        const DEFAULT_PERIODS = [['09:00','09:40'], ['09:50','10:30'], ['10:50','11:30'], ['11:40','12:20'], ['13:20','14:00'], ['14:10','14:50']];
        let clockInterval = null, bellInterval = null;
        const firedBells = new Set();

        function getTimetable() {
            const t = Storage.get('timetable', null) || {};
            const periods = Array.isArray(t.periods) && t.periods.length ? t.periods : DEFAULT_PERIODS.map(([start, end]) => ({ start, end }));
            const grid = (t.grid && typeof t.grid === 'object') ? t.grid : {};
            TT_DAYS.forEach((_, di) => { if (!Array.isArray(grid[di])) grid[di] = []; });
            return { periods, grid, alertEnd: Number(t.alertEnd) || 0, alertStart: Number(t.alertStart) || 0, sound: t.sound !== false, notify: !!t.notify };
        }
        function saveTimetable(t) { return Storage.set('timetable', t); }
        function toMin(hhmm) { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }

        function getNowStatus(date = new Date()) {
            const tt = getTimetable(); const dow = date.getDay();
            const off = schoolDayOff(date); // 주말·방학·공휴일·재량휴업일
            if (off) return { kind: 'off', ...off };
            const di = dow - 1; const now = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
            const ps = tt.periods.map((p, i) => ({ i, s: toMin(p.start), e: toMin(p.end), subj: (tt.grid[di] || [])[i] || '' })).filter(p => p.e > p.s).sort((a, b) => a.s - b.s);
            if (!ps.length) return { kind: 'off', title: '시간표 없음', sub: '시간표를 입력해 주세요' };
            const fmt = m => { m = Math.max(1, Math.ceil(m)); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
            const name = p => `${p.i + 1}교시${p.subj ? `(${p.subj})` : ''}`;
            const cur = ps.find(p => now >= p.s && now < p.e);
            if (cur) return { kind: 'class', title: `${cur.i + 1}교시${cur.subj ? ` · ${cur.subj}` : ''}`, sub: `끝나기까지 ${fmt(cur.e - now)}`, progress: (now - cur.s) / (cur.e - cur.s) };
            const next = ps.find(p => p.s > now);
            if (!next) return { kind: 'done', title: '오늘 수업 끝', sub: '오늘도 고생 많으셨어요' };
            const prev = [...ps].reverse().find(p => p.e <= now);
            if (!prev) return { kind: 'before', title: '수업 시작 전', sub: `${name(next)} 시작까지 ${fmt(next.s - now)}` };
            const gap = next.s - prev.e;
            return { kind: 'break', title: gap >= 40 ? '점심시간' : (gap >= 20 ? '중간놀이 시간' : '쉬는 시간'), sub: `${name(next)} 시작까지 ${fmt(next.s - now)}` };
        }
        function refreshNowStatus() {
            const st = getNowStatus();
            document.querySelectorAll('.now-status-title').forEach(el => el.textContent = st.title);
            document.querySelectorAll('.now-status-sub').forEach(el => el.textContent = st.sub);
            document.querySelectorAll('.now-status-bar').forEach(el => { el.style.width = st.kind === 'class' ? `${Math.round(st.progress * 100)}%` : '0%'; });
            const d = new Date(); document.querySelectorAll('.now-clock').forEach(el => el.textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`);
            if (typeof refreshTodayPeriods === 'function') refreshTodayPeriods(d);
        }
        function startClock() {
            if (clockInterval) clearInterval(clockInterval);
            refreshNowStatus();
            clockInterval = setInterval(() => { if (!document.querySelector('.now-status-title, .now-clock')) { clearInterval(clockInterval); clockInterval = null; return; } refreshNowStatus(); }, 10000);
        }

        // 종 알림: 앱(탭)이 열려 있는 동안 20초마다 확인. 백그라운드 탭은 브라우저가 1분 단위로 늦출 수 있어 2분 창으로 검사
        function checkBells() {
            const tt = getTimetable(); if (!(tt.alertEnd > 0 || tt.alertStart > 0)) return;
            const d = new Date(); const dow = d.getDay(); if (schoolDayOff(d)) return; // 쉬는 날에는 울리지 않음
            const nowMin = d.getHours() * 60 + d.getMinutes(); const di = dow - 1; const day = ymd(d);
            const inWindow = target => nowMin >= target && nowMin < target + 2;
            tt.periods.forEach((p, i) => {
                const subj = (tt.grid[di] || [])[i] || '';
                if (toMin(p.end) <= toMin(p.start)) return;
                if (tt.alertEnd > 0 && inWindow(toMin(p.end) - tt.alertEnd)) fireBell(`${day}-e${i}`, `${i + 1}교시 끝나기 ${tt.alertEnd}분 전`, subj ? `${subj} 수업을 마무리할 시간이에요.` : '수업을 마무리할 시간이에요.', tt);
                if (tt.alertStart > 0 && inWindow(toMin(p.start) - tt.alertStart)) fireBell(`${day}-s${i}`, `${i + 1}교시 시작 ${tt.alertStart}분 전`, subj ? `다음 시간은 ${subj}입니다.` : '다음 수업을 준비하세요.', tt);
            });
        }
        function fireBell(key, title, body, tt, force = false) {
            if (!force) { if (firedBells.has(key)) return; firedBells.add(key); }
            showToast(`🔔 ${title} · ${body}`, 'info');
            if (tt.sound) beep(2, 660);
            if (tt.notify && 'Notification' in window && Notification.permission === 'granted') {
                const opts = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: key };
                const plain = () => { try { new Notification(title, opts); } catch (e) {} };
                if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r => r.showNotification(title, opts)).catch(plain);
                else plain();
            }
        }
        function startBellWatcher() { if (bellInterval) return; checkBells(); bellInterval = setInterval(checkBells, 20000); }

        let ttEditRow = -1; // 휴대폰: 시간을 고칠 교시 (그 줄만 시간 입력칸을 펼침)
        function unlockVaultOnEnter(event) { if (event.key === 'Enter') unlockVaultFromForm(); }
        function editPeriodRow(i) { ttEditRow = i; rerenderKeepScroll(); }
        function testBell() { fireBell('test', '알림 테스트', '이렇게 알려 드려요.', getTimetable(), true); }
        function openRecordDraft(student, area) { recordStudent = student; recordArea = area; closeSetupWizard(); router.render(); }
        function showAttendanceDocs(kind) { document.getElementById('att-docs').textContent = ATT_KINDS[kind].docs; }
        function editCounselRecord(id) { counselEditId = id; router.render(); }
        function setCounselFilter(key, value) { counselFilter[key] = value; updateCounselList(); }
        function renderTimetable(container) {
            const tt = getTimetable(); const todayIdx = new Date().getDay() - 1;
            const inp = 'w-full min-w-[36px] sm:min-w-[64px] px-1 sm:px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm text-center outline-none focus:ring-2 focus:ring-blue-500';
            const sel = (key, val) => `<select data-on-change="setTTOption('${key}', Number(this.value))" class="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">${[0,1,2,3,5,10].map(n => `<option value="${n}" ${val === n ? 'selected' : ''}>${n ? `${n}분 전` : '끄기'}</option>`).join('')}</select>`;
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">시간표·종 알림</h2><p class="text-sm text-slate-500 dark:text-slate-400">우리 반 시간표를 입력하면 홈 화면에 '지금 몇 교시인지'가 보이고, 수업 끝나기 전에 알려 드려요.</p></div>

                    <div class="bg-gradient-to-r from-blue-600 to-indigo-600 rounded-3xl p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div>
                            <p class="text-xs font-bold text-blue-100 mb-1"><span class="now-clock">--:--</span> · 지금은</p>
                            <p class="now-status-title text-3xl font-extrabold">-</p>
                            <p class="now-status-sub text-sm text-blue-100 mt-1">-</p>
                            <div class="w-full md:w-72 bg-white/20 h-1.5 rounded-full overflow-hidden mt-3"><div class="now-status-bar bg-white h-full transition-all" style="width:0%"></div></div>
                        </div>
                        <button data-act="openPresent" data-arg="clock" class="min-h-[40px] self-start md:self-center px-4 py-2.5 bg-white/15 hover:bg-white/25 rounded-xl text-sm font-bold"><i class="fa-solid fa-expand"></i> 교실 화면에 띄우기</button>
                    </div>

                    <div class="bg-white dark:bg-slate-800 p-2 sm:p-4 md:p-6 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-sm font-bold text-slate-900 dark:text-white">주간 시간표 <span class="text-[11px] font-medium text-slate-400 whitespace-nowrap">(칸을 눌러 바로 입력 · 자동 저장)</span></h3>
                            <div class="flex flex-wrap gap-2">
                                <button data-act="addPeriod" class="min-h-[40px] px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg">+ 교시 추가</button>
                                <button data-act="resetPeriods" class="min-h-[40px] px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg">기본 시간 복원</button>
                                <button data-act="printTimetable" class="min-h-[40px] px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg"><i class="fa-solid fa-print"></i> 인쇄</button>
                            </div>
                        </div>
                        <div class="overflow-x-auto -mx-1 px-1">
                            <table class="w-full text-sm sm:min-w-[520px] md:min-w-[640px] border-separate" style="border-spacing:2px">
                                <thead><tr class="text-xs text-slate-500 dark:text-slate-400"><th class="w-5 sm:w-10 whitespace-nowrap text-[11px] sm:text-xs">교시</th><th class="w-[52px] sm:w-48 whitespace-nowrap">시간</th>${TT_DAYS.map((d, di) => `<th class="${di === todayIdx ? 'text-blue-600 dark:text-blue-400' : ''}">${d}${di === todayIdx ? '<span class="hidden sm:inline"> (오늘)</span>' : ''}</th>`).join('')}<th class="w-8"><span class="sr-only">삭제</span></th></tr></thead>
                                <tbody>${tt.periods.map((p, i) => `
                                    <tr>
                                        <td class="text-center font-bold text-slate-700 dark:text-slate-200">${i + 1}</td>
                                        <td><button type="button" data-on-click="editPeriodRow(${i})" class="min-h-[40px] ${ttEditRow === i ? 'hidden' : 'block'} sm:hidden w-full py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] leading-tight font-semibold tabular-nums text-slate-700 dark:text-slate-200" aria-label="${i + 1}교시 시간 ${escapeHTML(p.start)}부터 ${escapeHTML(p.end)}까지, 눌러서 고치기">${escapeHTML(p.start)}<br><span class="text-slate-400">~</span>${escapeHTML(p.end)}</button><div class="${ttEditRow === i ? 'flex' : 'hidden'} sm:flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-1 whitespace-nowrap"><input type="time" value="${escapeHTML(p.start)}" data-on-change="updatePeriod(${i}, 'start', this.value)" class="${inp} !px-1 tt-time" aria-label="${i + 1}교시 시작"><span class="hidden sm:inline text-slate-400">~</span><input type="time" value="${escapeHTML(p.end)}" data-on-change="updatePeriod(${i}, 'end', this.value)" class="${inp} !px-1 tt-time" aria-label="${i + 1}교시 끝"></div></td>
                                        ${TT_DAYS.map((d, di) => `<td><input type="text" maxlength="12" value="${escapeHTML((tt.grid[di] || [])[i] || '')}" data-on-input="updateSubject(${di}, ${i}, this.value)" placeholder="-" class="${inp} ${di === todayIdx ? 'ring-1 ring-blue-300 dark:ring-blue-700' : ''}" aria-label="${d}요일 ${i + 1}교시 과목"></td>`).join('')}
                                        <td class="w-8"><button data-on-click="removePeriod(${i})" class="min-h-[40px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 text-sm" aria-label="${i + 1}교시 삭제"><i class="fa-solid fa-xmark"></i></button></td>
                                    </tr>`).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4">
                        <h3 class="text-sm font-bold text-slate-900 dark:text-white"><i class="fa-solid fa-bell text-amber-500"></i> 종 알림</h3>
                        <div class="flex flex-wrap gap-6 items-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                            <label class="flex items-center gap-2">수업 끝나기 ${sel('alertEnd', tt.alertEnd)}</label>
                            <label class="flex items-center gap-2">수업 시작 ${sel('alertStart', tt.alertStart)}</label>
                            <label class="flex items-center gap-2 cursor-pointer"><input type="checkbox" ${tt.sound ? 'checked' : ''} data-on-change="setTTOption('sound', this.checked)" class="w-4 h-4 rounded"> 알림음</label>
                            <label class="flex items-center gap-2 cursor-pointer"><input type="checkbox" ${tt.notify ? 'checked' : ''} data-on-change="toggleTTNotify(this)" class="w-4 h-4 rounded"> 기기 알림(팝업)</label>
                            <button data-on-click="testBell()" class="min-h-[40px] px-3 py-1.5 bg-slate-100 dark:bg-slate-700 rounded-lg font-bold">테스트</button>
                        </div>
                        <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">※ 주말·공휴일과 학사일정에 넣은 방학에는 울리지 않아요. 재량휴업일은 우리 학교 팩 일정에 '재량휴업일'로 적으면 함께 쉬어요. 알림은 이 앱(탭)이 열려 있을 때 울려요. 창을 최소화해도 되지만, 탭을 닫거나 휴대폰 화면이 꺼지면 울리지 않을 수 있어요. (서버 없는 앱이라 백그라운드 푸시는 지원하지 않아요)</p>
                    </div>
                </div>
            ` + FOOTER_HTML;
            startClock();
        }
        function updatePeriod(i, key, value) { const tt = getTimetable(); if (!tt.periods[i] || !/^\d{2}:\d{2}$/.test(value)) { rerenderKeepScroll(); return; } tt.periods[i][key] = value; saveTimetable(tt); refreshNowStatus(); }
        function updateSubject(di, i, value) { const tt = getTimetable(); tt.grid[di][i] = value.trim(); saveTimetable(tt); refreshNowStatus(); }
        function addPeriod() {
            const tt = getTimetable(); if (tt.periods.length >= 10) { showToast('교시는 10개까지 만들 수 있어요.', 'error'); return; }
            const last = tt.periods[tt.periods.length - 1]; const s = last ? toMin(last.end) + 10 : 540; const f = m => `${pad2(Math.floor(m / 60) % 24)}:${pad2(m % 60)}`;
            tt.periods.push({ start: f(s), end: f(s + 40) }); saveTimetable(tt); rerenderKeepScroll();
        }
        function removePeriod(i) {
            const before = JSON.parse(JSON.stringify(getTimetable()));
            const tt = getTimetable(); tt.periods.splice(i, 1); TT_DAYS.forEach((_, di) => tt.grid[di].splice(i, 1)); if (!saveTimetable(tt)) return; rerenderKeepScroll();
            deleteWithUndo(`${i + 1}교시를 지웠어요. (요일별 과목 포함)`, () => { if (!saveTimetable(before)) return false; if (router.current === 'timetable') rerenderKeepScroll(); });
        }
        function resetPeriods() {
            if (!confirm('교시 시간을 기본값(40분 수업 · 6교시)으로 되돌릴까요? 과목은 그대로 둡니다.')) return;
            const tt = getTimetable(); tt.periods = DEFAULT_PERIODS.map(([start, end]) => ({ start, end })); saveTimetable(tt); rerenderKeepScroll();
        }
        function setTTOption(k, v) { const tt = getTimetable(); tt[k] = v; if (!saveTimetable(tt)) return; firedBells.clear(); showToast('알림 설정을 저장했습니다.', 'info'); }
        async function toggleTTNotify(el) {
            if (el.checked) {
                if (!('Notification' in window)) { showToast('이 브라우저는 기기 알림을 지원하지 않아요. 알림음과 화면 알림만 사용돼요.', 'error'); el.checked = false; return; }
                let perm = Notification.permission;
                if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; } }
                if (perm !== 'granted') { showToast('알림 권한이 허용되지 않았어요. 브라우저 설정에서 허용해 주세요.', 'error'); el.checked = false; return; }
            }
            setTTOption('notify', el.checked);
        }
        function printTimetable() {
            const tt = getTimetable(); const s = getSettings();
            printHTML(`<div class="pl-table"><h1>${escapeHTML(s.className ? s.className + ' ' : '')}시간표</h1><table><thead><tr><th>교시</th><th>시간</th>${TT_DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${tt.periods.map((p, i) => `<tr><td>${i + 1}</td><td>${escapeHTML(p.start)}~${escapeHTML(p.end)}</td>${TT_DAYS.map((_, di) => `<td>${escapeHTML((tt.grid[di] || [])[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        }

        // ====================================================
        // 4. 전체 화면(교실 TV·전자칠판) 모드
        // ====================================================
        let presentKind = null, presentIsFullscreen = false, presentWakeLock = null;
        async function requestPresentWakeLock() {
            try {
                if ('wakeLock' in navigator && navigator.wakeLock?.request && !presentWakeLock) {
                    presentWakeLock = await navigator.wakeLock.request('screen');
                    presentWakeLock.addEventListener?.('release', () => { presentWakeLock = null; });
                }
            } catch (_) {}
        }
        function releasePresentWakeLock() {
            try { if (presentWakeLock) { presentWakeLock.release(); presentWakeLock = null; } } catch (_) { presentWakeLock = null; }
        }
        function setTimerPreset(sec) { pauseTimer(); timerSeconds = sec; updateTimerDisplay(); }
        function openPresent(kind) {
            if (kind === 'seat') kind = 'seats';
            const ov = document.getElementById('present-overlay'); if (!ov) return;
            if (Vault.namesLocked() && ['pick', 'seats'].includes(kind)) { showToast('학급 명단이 잠겨 있어요. 학급 도구에서 잠금을 먼저 풀어 주세요.', 'info'); if (!presentKind) router.navigate('tools-class'); return; }
            presentKind = kind; unlockAudio(); requestPresentWakeLock();
            const bigBtn = 'px-6 py-3 rounded-2xl text-lg font-bold transition';
            const tabs = [
                ['today', 'fa-table-columns', '오늘 우리 반'],
                ['timer', 'fa-stopwatch', '타이머'],
                ['pick', 'fa-wand-magic-sparkles', '발표자 뽑기'],
                ['seats', 'fa-chair', '자리 배치표'],
                ['clock', 'fa-clock', '현재 교시·시계'],
                ['memo', 'fa-chalkboard', '칠판 알림 메모']
            ];
            const navBar = `<div class="absolute top-3 sm:top-4 left-3 sm:left-4 right-16 flex flex-nowrap sm:flex-wrap overflow-x-auto hide-scrollbar items-center gap-1.5 sm:gap-2 pr-2 z-10">${tabs.map(([k, ic, label]) => `<button type="button" data-on-click="openPresent('${k}')" class="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${presentKind === k ? 'bg-white text-slate-900 shadow-lg' : 'bg-white/10 hover:bg-white/20 text-slate-200'}"><i class="fa-solid ${ic}"></i><span>${label}</span></button>`).join('')}</div>`;
            let body = '';
            if (kind === 'timer') {
                body = `<div class="timer-display-text font-black tabular-nums leading-none tracking-tighter" style="font-size:min(26vw,44vh)">00:00</div>
                    <div class="flex flex-wrap gap-2 justify-center mt-6">
                        ${[[60,'1분'],[180,'3분'],[300,'5분'],[600,'10분']].map(([sec, lbl]) => `<button data-on-click="setTimerPreset(${sec})" class="min-h-[40px] px-4 py-1.5 rounded-xl text-sm font-bold bg-white/10 hover:bg-white/20 text-slate-200">${lbl}</button>`).join('')}
                    </div>
                    <div class="flex flex-wrap gap-3 justify-center mt-6">
                        <button data-on-click="addTimer(-60)" class="min-h-[40px] ${bigBtn} bg-white/10 hover:bg-white/20">-1분</button>
                        <button data-act="toggleTimer" class="min-h-[40px] ${bigBtn} bg-blue-600 hover:bg-blue-500 min-w-[140px]"><span class="timer-toggle-label">시작</span></button>
                        <button data-act="addTimer" data-arg-num="60" class="min-h-[40px] ${bigBtn} bg-white/10 hover:bg-white/20">+1분</button>
                        <button data-act="resetTimer" class="min-h-[40px] ${bigBtn} bg-white/10 hover:bg-white/20">리셋</button>
                    </div>
                    <p class="text-slate-400 text-sm mt-6">스페이스: 시작/정지 · ↑↓: 1분 더하기/빼기 · R: 리셋 · Esc: 닫기</p>`;
            } else if (kind === 'pick') {
                const hasNames = getClassNames().length > 0;
                body = `<p class="text-2xl md:text-3xl text-slate-400 font-bold mb-6">오늘의 발표자는?</p>
                    <div id="present-pick" class="font-black text-amber-300 break-all" style="font-size:min(14vw,26vh)">?</div>
                    <div class="flex flex-wrap gap-3 justify-center mt-10">
                        <button data-act="pickRandom" class="min-h-[40px] ${bigBtn} bg-rose-600 hover:bg-rose-500"><i class="fa-solid fa-wand-magic-sparkles"></i> 1명 뽑기</button>
                        <button data-act="resetPicked" class="min-h-[40px] ${bigBtn} bg-white/10 hover:bg-white/20 text-base">기록 초기화</button>
                        ${!hasNames ? `<button data-on-click="closePresent(); openSetupWizard();" class="min-h-[40px] ${bigBtn} bg-emerald-600 hover:bg-emerald-500 text-base"><i class="fa-solid fa-users mr-1"></i>학급 명단 등록하기</button>` : ''}
                    </div>
                    <p class="pick-remain text-slate-400 text-base mt-4"></p>
                    <p class="text-slate-500 text-sm mt-4">스페이스·엔터: 뽑기 · Esc: 닫기</p>`;
            } else if (kind === 'seats') {
                if (!Storage.get('seat_result', null)?.names?.length && getClassNames().length > 0) generateSeats();
                const hasNames = getClassNames().length > 0;
                body = `<div class="mb-6 flex flex-wrap items-center gap-4 justify-center"><span class="px-10 sm:px-16 py-2.5 sm:py-3 bg-white/15 rounded-xl text-base sm:text-xl font-bold">교 탁</span><button data-on-click="generateSeats(); openPresent('seats');" class="min-h-[40px] px-4 py-2.5 sm:py-3 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-xs sm:text-sm font-bold shadow"><i class="fa-solid fa-shuffle mr-1"></i>다시 배치</button>${!hasNames ? `<button data-on-click="closePresent(); openSetupWizard();" class="min-h-[40px] px-4 py-2.5 sm:py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs sm:text-sm font-bold shadow"><i class="fa-solid fa-users mr-1"></i>학급 명단 등록하기</button>` : ''}</div><div id="present-seats-grid" class="w-full overflow-x-auto">${seatsHTML(Storage.get('seat_result', null), true)}</div>`;
            } else if (kind === 'clock') {
                body = `<div class="now-clock font-black tabular-nums leading-none" style="font-size:min(22vw,34vh)">--:--</div>
                    <p class="now-status-title font-extrabold mt-6" style="font-size:min(8vw,10vh)">-</p>
                    <p class="now-status-sub text-slate-300 mt-2" style="font-size:min(4vw,5vh)">-</p>
                    <div class="w-[min(70vw,720px)] bg-white/15 h-3 rounded-full overflow-hidden mt-8"><div class="now-status-bar bg-blue-400 h-full transition-all" style="width:0%"></div></div>`;
            } else if (kind === 'today') {
                body = presentTodayHTML();
            } else if (kind === 'memo') {
                const note = getSettings().presentNote || '1. 교과서와 필기도구 준비하기\n2. 모둠별로 오늘의 탐구 주제 이야기 나누기\n3. 다 마친 모둠은 조용히 손들기 ✋';
                body = `<div class="w-[min(92vw,960px)] text-left space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-sm sm:text-lg font-extrabold text-amber-300"><i class="fa-solid fa-chalkboard mr-2"></i>오늘의 활동 · 칠판 안내판 (직접 클릭해 수정하세요)</span>
                        <div class="flex items-center gap-2">
                            <button type="button" data-act="toggleTimer" class="min-h-[40px] px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-amber-300 text-sm sm:text-base font-extrabold tabular-nums transition" title="클릭하여 타이머 시작/일시정지"><i class="fa-solid fa-stopwatch mr-1"></i><span class="timer-display-text">05:00</span></button>
                            <span class="now-clock text-xl sm:text-2xl font-black text-slate-300 tabular-nums">--:--</span>
                        </div>
                    </div>
                    <textarea id="present-memo-input" data-on-input="saveSetting('presentNote', this.value)" rows="6" class="w-full p-4 sm:p-6 rounded-3xl bg-white/10 border-2 border-white/20 text-white font-extrabold leading-relaxed outline-none focus:border-amber-300 resize-none" style="font-size:clamp(18px,4.2vw,42px)">${escapeHTML(note)}</textarea>
                </div>`;
            }
            ov.innerHTML = `${navBar}<button data-act="closePresent" class="absolute top-3 sm:top-4 right-3 sm:right-4 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-white/10 hover:bg-white/20 text-xl sm:text-2xl z-10 flex items-center justify-center" aria-label="전체 화면 닫기"><i class="fa-solid fa-xmark"></i></button><div class="w-full h-full flex flex-col items-center justify-center p-4 sm:p-6 pt-16 sm:pt-20 text-center overflow-auto">${body}</div>`;
            ov.classList.remove('hidden'); ov.classList.add('flex');
            if (ov.requestFullscreen && document.fullscreenElement !== ov) ov.requestFullscreen().catch(() => {});
            document.removeEventListener('keydown', presentKeyHandler);
            document.addEventListener('keydown', presentKeyHandler);
            if (kind === 'timer' || kind === 'memo' || kind === 'today') updateTimerDisplay();
            if (kind === 'pick') updatePickRemain();
            if (kind === 'clock' || kind === 'memo' || kind === 'today') startClock();
        }
        function closePresent() {
            if (!presentKind) return;
            presentKind = null; presentIsFullscreen = false; releasePresentWakeLock();
            const ov = document.getElementById('present-overlay'); if (ov) { ov.classList.add('hidden'); ov.classList.remove('flex'); ov.innerHTML = ''; }
            document.removeEventListener('keydown', presentKeyHandler);
            if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
            if (router.current === 'home' || router.current === 'timetable') startClock();
        }
        function presentKeyHandler(e) {
            if (e.isComposing) return;
            if (e.key === 'Escape') { closePresent(); return; }
            if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
            if (presentKind === 'timer' || presentKind === 'today') {
                if (e.code === 'Space') { e.preventDefault(); toggleTimer(); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); addTimer(60); }
                else if (e.key === 'ArrowDown') { e.preventDefault(); addTimer(-60); }
                else if (e.key === 'r' || e.key === 'R') resetTimer();
            } else if (presentKind === 'pick' && (e.code === 'Space' || e.key === 'Enter')) { e.preventDefault(); pickRandom(); }
        }
        // 브라우저 Esc로 전체 화면이 풀리면 오버레이도 함께 닫기
        // (오버레이가 실제로 전체 화면이 된 뒤에 풀린 경우에만 닫음 → 이전 전체 화면 해제 이벤트가 새 화면을 닫는 경쟁 상태 방지)
        document.addEventListener('fullscreenchange', () => {
            const ov = document.getElementById('present-overlay');
            if (document.fullscreenElement && document.fullscreenElement === ov) { presentIsFullscreen = true; return; }
            if (!document.fullscreenElement && presentKind && presentIsFullscreen) closePresent();
        });

        // ====================================================
        // 7. 생기부 문장 도우미 (학생별 관리 · 엑셀 CSV 내보내기 · 문장 공유)
        // ====================================================
        const RECORD_AREAS = [
            { id: 'behavior', name: '행동특성 및 종합의견' },
            { id: 'subject', name: '교과 세부능력 및 특기사항' },
            { id: 'activity', name: '창의적 체험활동 특기사항' }
        ];
        const RECORD_LIMITS = [{ b: 1500, label: '500자 (1,500바이트)' }, { b: 2100, label: '700자 (2,100바이트)' }, { b: 3000, label: '1,000자 (3,000바이트)' }];
        const PHRASE_BANK = {
            '학습 태도': ['수업 시간에 바른 자세로 경청하며 궁금한 점을 적극적으로 질문함.', '배운 내용을 스스로 정리하는 습관이 있어 학습 내용을 오래 기억함.', '과제를 기한 내에 성실하게 완성하며 끝까지 해결하려는 끈기가 있음.', '어려운 문제도 포기하지 않고 여러 방법으로 해결하려고 노력함.', '모둠 학습에서 자신의 생각을 조리 있게 발표함.'],
            '책임감·성실': ['맡은 역할을 책임감 있게 수행하여 학급 운영에 도움을 줌.', '1인 1역 활동에서 자신의 역할을 빠짐없이 성실하게 수행함.', '약속과 규칙을 잘 지키며 친구들에게 모범이 됨.', '학급 물건을 소중히 다루고 주변을 깨끗하게 정리함.'],
            '배려·협력': ['친구의 어려움을 먼저 알아차리고 도움을 주는 따뜻한 마음을 지님.', '모둠 활동에서 친구들의 의견을 존중하며 협력하여 과제를 해결함.', '다른 사람의 입장을 헤아려 말과 행동을 조심하는 배려심이 돋보임.', '갈등 상황에서 차분하게 대화로 해결하려는 태도를 보임.'],
            '리더십': ['학급 회의에서 다양한 의견을 모아 합리적인 결론을 이끌어 냄.', '모둠장으로서 역할을 공평하게 나누고 친구들을 격려하며 활동을 이끎.', '새로운 활동을 제안하고 친구들의 참여를 이끌어 내는 적극성이 있음.'],
            '자기관리': ['자신의 감정을 적절하게 표현하고 조절할 줄 앎.', '스스로 계획을 세워 실천하고 결과를 되돌아보는 습관이 있음.', '실수를 인정하고 고치려는 자세가 바름.'],
            '창의·탐구': ['호기심이 많아 궁금한 것을 끝까지 탐구하는 자세가 돋보임.', '독창적인 아이디어로 문제를 새롭게 해결하는 능력이 있음.', '관찰한 내용을 꼼꼼하게 기록하고 그 까닭을 스스로 찾아봄.'],
            '교우관계': ['밝고 긍정적인 성격으로 친구들과 두루 원만하게 지냄.', '친구의 좋은 점을 찾아 칭찬하며 학급 분위기를 따뜻하게 만듦.', '새로 온 친구가 학급에 잘 적응하도록 먼저 다가가 도움을 줌.'],
            '성장·변화': ['학기 초에 비해 자신감이 크게 향상되어 발표에 적극적으로 참여함.', '꾸준한 노력으로 기초 학습 능력이 눈에 띄게 향상됨.', '친구와의 관계에서 자기 생각을 부드럽게 표현하는 방법을 익혀 가고 있음.'],
            '예술·체육': ['음악 활동에 즐겁게 참여하며 리듬감이 좋아 합주에서 중심 역할을 함.', '미술 활동에서 색채 감각이 뛰어나고 개성 있는 표현을 함.', '체육 활동에서 규칙을 잘 지키며 끝까지 최선을 다함.'],
            '진로': ['자신이 좋아하는 일과 잘하는 일을 탐색하며 꿈에 대해 구체적으로 생각해 봄.', '다양한 직업에 관심을 가지고 관련 정보를 스스로 찾아봄.']
        };
        // 학교생활기록부 기재요령의 대표적인 '기재 불가·주의' 항목을 단순 패턴으로 점검 (최종 판단은 당해 연도 기재요령 기준)
        const RECORD_RULES = [
            { re: /학원|과외|학습지|인강|사교육/g, level: '금지', msg: '사교육 관련 내용은 기재할 수 없어요.' },
            { re: /토익|TOEIC|토플|TOEFL|텝스|TEPS|HSK|JLPT|JPT|DELF|한자\s*능력|한국사\s*능력|인증\s*시험|급수\s*취득/gi, level: '금지', msg: '공인어학시험·각종 인증시험 성적은 기재할 수 없어요.' },
            { re: /교외|외부\s*대회|교외\s*대회|시\s*대회|도\s*대회|전국\s*대회/g, level: '금지', msg: '교외 대회·수상 실적은 기재할 수 없어요.' },
            { re: /논문|특허|발명\s*품?\s*등록|출판|저서/g, level: '금지', msg: '논문·특허·도서 출간 실적은 기재할 수 없어요.' },
            { re: /(아버지|어머니|아빠|엄마|부모님?|보호자)(의|는|은|가|께서)?\s*(직업|직장|회사|사업|의사|변호사|교수|판사|검사|사장|대표)/g, level: '금지', msg: '부모의 사회·경제적 지위를 짐작하게 하는 내용은 기재할 수 없어요.' },
            { re: /[가-힣]{2,}대학교|대학원|[가-힣]{2,}대학(?!생)/g, level: '금지', msg: '특정 대학명은 기재할 수 없어요.' },
            { re: /유튜브|YouTube|인스타그램|틱톡|네이버|카카오|구글|삼성|애플/gi, level: '주의', msg: '특정 상호·브랜드·플랫폼 이름은 가급적 쓰지 않아요.' },
            { re: /산만|문제아|폭력적|게으르|게으름|불성실|거짓말|말썽|이기적/g, level: '주의', msg: '부정적인 표현은 구체적 행동과 변화 가능성을 함께 긍정적으로 서술해요.' },
            { re: /[가-힣]다\.(?=\s|$)/g, level: '주의', msg: "'~다.' 대신 '~함.', '~임.'처럼 명사형으로 끝맺는 것이 일반적이에요." },
            { re: /[~!♡♥★☆^]|[\u{1F300}-\u{1FAFF}]/gu, level: '주의', msg: '특수문자·이모지는 쓰지 않아요.' },
            { re: / {2,}/g, level: '주의', msg: '공백이 두 칸 이상 연속으로 들어갔어요.' }
        ];
        let recordArea = 'behavior';

        function getRecordDrafts() { return Storage.get('record_drafts', {}); }
        function getRecordLimit(area) { return Number((Storage.get('record_limits', {}))[area]) || 1500; }
        function checkRecord(text) {
            const found = [];
            RECORD_RULES.forEach(rule => { rule.re.lastIndex = 0; let m; while ((m = rule.re.exec(text)) !== null) { found.push({ start: m.index, end: m.index + m[0].length, text: m[0], rule }); if (m[0].length === 0) rule.re.lastIndex++; } });
            found.sort((a, b) => a.start - b.start || (a.rule.level === '금지' ? -1 : 1));
            const out = []; let lastEnd = -1;
            found.forEach(f => { if (f.start >= lastEnd) { out.push(f); lastEnd = f.end; } });
            return out;
        }
        function getRecordStudents() {
            const fromClass = parseNameList(Storage.get('class_names', ''));
            const fromDrafts = Object.keys(getRecordDrafts()).filter(k => k.startsWith('student:')).map(k => k.split(':')[1]).filter(Boolean);
            return [...new Set([...fromClass, ...fromDrafts])];
        }

        function renderToolsRecord(container) {
            if (Vault.isLocked()) { container.innerHTML = vaultLockHTML('생기부 초안') + FOOTER_HTML; setTimeout(() => document.getElementById('vault-pw')?.focus(), 30); return; }
            const area = RECORD_AREAS.find(a => a.id === recordArea) || RECORD_AREAS[0];
            const allDrafts = getRecordDrafts();
            const draft = allDrafts[recordDraftKey(area.id, recordStudent)] || '';
            const students = getRecordStudents();
            const curIdx = recordStudent ? students.indexOf(recordStudent) : -1;
            const prevStudent = curIdx > 0 ? students[curIdx - 1] : '';
            const nextStudent = curIdx >= 0 && curIdx < students.length - 1 ? students[curIdx + 1] : (curIdx === -1 && students.length ? students[0] : '');
            const myPhrases = Storage.get('record_my_phrases', []);
            const bank = { ...PHRASE_BANK, ...(myPhrases.length ? { '내 문장': myPhrases } : {}) };
            const studentCounsel = recordStudent ? getCounsel().filter(r => r.student === recordStudent).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5) : [];
            const counselBridgeHTML = studentCounsel.length ? `
                <details class="rounded-2xl bg-amber-50/70 dark:bg-amber-900/20 border border-amber-200/80 dark:border-amber-800/50 px-3.5 py-2.5 text-xs">
                    <summary class="cursor-pointer font-extrabold text-amber-800 dark:text-amber-300 flex items-center justify-between">
                        <span><i class="fa-solid fa-comments mr-1.5"></i>${escapeHTML(recordStudent)} 학생 상담·관찰 메모 (${studentCounsel.length}건) 참고하기</span>
                        <span class="text-[11px] font-semibold text-amber-600 dark:text-amber-400">펼치기 ▾</span>
                    </summary>
                    <div class="mt-2.5 pt-2 border-t border-amber-200/60 dark:border-amber-800/40 space-y-1.5 text-slate-700 dark:text-slate-200">
                        ${studentCounsel.map(c => `<div class="flex flex-wrap gap-1.5 items-baseline"><span class="font-bold text-amber-700 dark:text-amber-300 shrink-0">${escapeHTML(c.date || '')}</span>${c.topic ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-[10px] font-bold">${escapeHTML(c.topic)}</span>` : ''}<span class="text-slate-600 dark:text-slate-300">${escapeHTML(c.summary || '')}</span></div>`).join('')}
                    </div>
                </details>` : '';
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white flex flex-wrap items-center gap-x-2 gap-y-1">생기부 문장 도우미 ${saveBadgeHTML(['record_drafts'])}</h2><p class="text-sm text-slate-500 dark:text-slate-400">우리 반 학생별로 문장을 조합·저장하고, 나이스 바이트와 기재 금지어를 점검한 뒤 엑셀(CSV)로 한 번에 내보내세요.</p></div>
                        <div class="flex flex-wrap gap-2">
                            <button type="button" data-act="exportRecordsCSV" class="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow"><i class="fa-solid fa-file-csv mr-1"></i>학급 전체 엑셀(CSV) 내보내기</button>
                            <button type="button" data-act="openRecordAudit" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-200 text-xs font-bold"><i class="fa-solid fa-list-check mr-1"></i>반 전체 마감 점검</button>
                            <button type="button" data-act="openSetupWizard" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"><i class="fa-solid fa-users mr-1"></i>학생 명단 편집</button>
                        </div>
                    </div>

                    <!-- 학생별 선택 바 -->
                    <div class="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-2">
                                <span class="text-xs font-extrabold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-user-check text-blue-600 mr-1"></i>작성 대상:</span>
                                <button type="button" data-act="switchRecordStudent" data-arg="" class="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition ${!recordStudent ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">공통 연습장</button>
                                ${recordStudent ? `<span class="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-blue-600 text-white shadow">${escapeHTML(recordStudent)} (${curIdx + 1}/${students.length}번)</span>` : ''}
                            </div>
                            ${students.length ? `<div class="flex items-center gap-1.5">
                                <button type="button" ${prevStudent ? `data-st="${escapeHTML(prevStudent)}" data-act="switchRecordStudent" data-arg-key="st"` : 'disabled'} class="min-h-[40px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 disabled:opacity-40">← 이전 학생</button>
                                <button type="button" ${nextStudent ? `data-st="${escapeHTML(nextStudent)}" data-act="switchRecordStudent" data-arg-key="st"` : 'disabled'} class="min-h-[40px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 disabled:opacity-40">다음 학생 →</button>
                            </div>` : ''}
                        </div>
                        ${students.length ? `<div class="flex flex-wrap gap-1.5">${students.map((st, idx) => {
                            const hasDraft = RECORD_AREAS.some(a => (allDrafts[recordDraftKey(a.id, st)] || '').trim().length > 0);
                            const active = recordStudent === st;
                            return `<button type="button" data-st="${escapeHTML(st)}" data-act="switchRecordStudent" data-arg-key="st" class="min-h-[40px] px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 ${active ? 'bg-blue-600 text-white shadow' : hasDraft ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}"><span>${idx + 1}. ${escapeHTML(st)}</span>${hasDraft ? '<i class="fa-solid fa-check text-[10px]"></i>' : ''}</button>`;
                        }).join('')}</div>` : `<p class="text-xs text-slate-400">학급 세팅에서 학생 명단을 등록하면 번호순으로 한 명씩 클릭하며 생기부를 작성할 수 있어요.</p>`}
                    </div>

                    <div class="flex flex-wrap gap-2">${RECORD_AREAS.map(a => {
                        const hasAreaDraft = (allDrafts[recordDraftKey(a.id, recordStudent)] || '').trim().length > 0;
                        return `<button data-on-click="switchRecordArea('${a.id}')" class="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${a.id === area.id ? 'bg-blue-600 text-white shadow' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}">${a.name}${hasAreaDraft ? ' ●' : ''}</button>`;
                    }).join('')}</div>
                    <div class="grid grid-cols-1 lg:grid-cols-5 gap-6">
                        <div class="lg:col-span-3 space-y-4">
                            <div class="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-3">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <label for="record-editor" class="text-sm font-bold text-slate-900 dark:text-white">${recordStudent ? `[${escapeHTML(recordStudent)}] ` : ''}${area.name}</label>
                                    <select data-on-change="setRecordLimit(Number(this.value))" class="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200" aria-label="글자 수 제한">${RECORD_LIMITS.map(l => `<option value="${l.b}" ${getRecordLimit(area.id) === l.b ? 'selected' : ''}>제한 ${l.label}</option>`).join('')}</select>
                                </div>
                                ${counselBridgeHTML}
                                <textarea id="record-editor" rows="9" data-on-input="onRecordInput()" data-on-compositionend="onRecordInput()" placeholder="“문장 조각”을 누르면 여기에 이어서 들어가요. 직접 써도 됩니다." class="w-full p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm leading-relaxed text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 resize-y">${escapeHTML(draft)}</textarea>
                                <p id="record-save-status" class="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">입력하면 이 브라우저에 저장합니다.</p>
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <div class="flex-1 min-w-[200px]">
                                        <div class="flex justify-between text-xs mb-1"><span id="record-count" class="font-semibold text-slate-600 dark:text-slate-300"></span><span id="record-bytes" class="font-bold"></span></div>
                                        <div class="w-full bg-slate-100 dark:bg-slate-700 h-2 rounded-full overflow-hidden"><div id="record-bar" class="h-full transition-all" style="width:0%"></div></div>
                                    </div>
                                    <div class="flex gap-2">
                                        <button data-act="clearRecord" class="min-h-[40px] px-3 py-2 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold rounded-xl">지우기</button>
                                        ${aiButtonHTML('record-editor', 'record')}
                                        <button data-on-click="copyFieldValue('record-editor', '복사했습니다. 나이스에 붙여 넣으세요.')" class="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow"><i class="fa-regular fa-copy"></i> 복사</button>
                                    </div>
                                </div>
                            </div>
                            <div class="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-3">
                                <h3 class="text-sm font-bold text-slate-900 dark:text-white"><i class="fa-solid fa-spell-check text-emerald-500"></i> 기재 점검</h3>
                                <div id="record-issues" class="space-y-2"></div>
                                <div id="record-preview" class="hidden p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words"></div>
                                <p class="text-[11px] text-slate-400 dark:text-slate-500">학교생활기록부 기재요령의 대표 항목을 단순 패턴으로 점검해요. 잡아내지 못하는 표현도 있으니, 최종 판단은 당해 연도 교육부·교육청 기재요령을 따르세요.</p>
                            </div>
                        </div>
                        <div class="lg:col-span-2 bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4 lg:max-h-[80vh] lg:overflow-y-auto hide-scrollbar">
                            <div class="flex items-center justify-between gap-2">
                                <h3 class="text-sm font-bold text-slate-900 dark:text-white"><i class="fa-solid fa-puzzle-piece text-purple-500"></i> 문장 조각 <span class="text-[11px] font-medium text-slate-400">(누르면 추가)</span></h3>
                                ${myPhrases.length ? `<button type="button" data-act="shareMyPhrases" class="min-h-[40px] text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline"><i class="fa-solid fa-share-nodes"></i> 내 문장 공유</button>` : ''}
                            </div>
                            ${Object.entries(bank).map(([cat, list]) => `
                                <div><p class="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">${escapeHTML(cat)}</p>
                                <div class="space-y-1.5">${list.map((p, i) => `<div class="flex items-start gap-1"><button data-p="${escapeHTML(p)}" data-act="appendPhrase" data-arg-key="p" class="min-h-[40px] flex-1 text-left px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-700 border border-slate-100 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 transition">${escapeHTML(p)}</button>${cat === '내 문장' ? `<button data-on-click="removeMyPhrase(${i})" class="min-h-[40px] p-2 text-slate-400 hover:text-rose-500" aria-label="내 문장 삭제"><i class="fa-solid fa-xmark"></i></button>` : ''}</div>`).join('')}</div></div>`).join('')}
                            <div class="pt-3 border-t border-slate-100 dark:border-slate-700 space-y-2">
                                <div class="flex items-center justify-between">
                                    <p class="text-xs font-bold text-slate-500 dark:text-slate-400">내 문장 추가</p>
                                    <button type="button" data-act="promptImportSharedPhrases" class="min-h-[40px] text-[11px] font-bold text-slate-500 hover:text-purple-600"><i class="fa-solid fa-file-import"></i> 동료 문장 가져오기</button>
                                </div>
                                <div class="flex gap-2"><input id="my-phrase-input" type="text" maxlength="200" placeholder="자주 쓰는 문장을 저장해 두세요" class="flex-1 min-w-0 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none"><button data-act="addMyPhrase" class="min-h-[40px] shrink-0 whitespace-nowrap px-3 bg-purple-600 text-white text-xs font-bold rounded-lg">저장</button></div>
                            </div>
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
            updateRecordAnalysis();
        }
        let pendingRecordDraft = null, recordDraftTimer = null, recordStudent = '';
        function recordDraftKey(area = recordArea, student = recordStudent) { return student ? `student:${student}:${area}` : area; }
        function captureRecordDraft() {
            const el = document.getElementById('record-editor');
            if (!el) return;
            pendingRecordDraft = { key: recordDraftKey(recordArea, recordStudent), text: el.value };
            const status = document.getElementById('record-save-status'); if (status) status.textContent = '저장 중…';
            clearTimeout(recordDraftTimer);
            recordDraftTimer = setTimeout(saveRecordDraftNow, 400);
        }
        function saveRecordDraftNow() {
            clearTimeout(recordDraftTimer);
            if (!pendingRecordDraft) return true;
            const draft = pendingRecordDraft;
            const saved = getRecordDrafts();
            saved[draft.key] = draft.text;
            if (!Storage.set('record_drafts', saved)) {
                const status = document.getElementById('record-save-status');
                if (status) status.innerHTML = '저장하지 못했습니다. <button type="button" data-act="saveRecordDraftNow" class="min-h-[40px] underline font-bold">다시 시도</button> · 아래 복사 버튼으로 내용을 보관할 수 있습니다.';
                return false;
            }
            if (pendingRecordDraft === draft) pendingRecordDraft = null;
            const status = document.getElementById('record-save-status'); if (status) status.textContent = '이 브라우저에 저장됨';
            return true;
        }
        function switchRecordArea(id) {
            captureRecordDraft();
            if (!saveRecordDraftNow()) return;
            recordArea = id; router.render();
        }
        function switchRecordStudent(student) {
            captureRecordDraft();
            if (!saveRecordDraftNow()) return;
            recordStudent = student || ''; router.render();
        }
        function onRecordInput() { updateRecordAnalysis(); captureRecordDraft(); }
        function updateRecordAnalysis() {
            const el = document.getElementById('record-editor'); if (!el) return;
            const text = el.value; const bytes = neisBytes(text); const limit = getRecordLimit(recordArea); const over = bytes > limit;
            document.getElementById('record-count').textContent = `${text.length.toLocaleString()}자 (공백 제외 ${text.replace(/\s/g, '').length.toLocaleString()}자)`;
            const bEl = document.getElementById('record-bytes'); bEl.textContent = `${bytes.toLocaleString()} / ${limit.toLocaleString()}바이트${over ? ` (${(bytes - limit).toLocaleString()} 초과)` : ''}`;
            bEl.className = `font-bold ${over ? 'text-rose-600' : 'text-blue-600 dark:text-blue-400'}`;
            const bar = document.getElementById('record-bar'); bar.style.width = `${Math.min(100, Math.round(bytes / limit * 100))}%`; bar.className = `h-full transition-all ${over ? 'bg-rose-500' : 'bg-blue-600'}`;
            const issues = checkRecord(text);
            const endCounts = {};
            (text.match(/[가-힣]{2,}(?:함|임|됨|보임|돋보임|있음|줌)\./g) || []).forEach(w => { endCounts[w] = (endCounts[w] || 0) + 1; });
            const repeatedEnds = Object.entries(endCounts).filter(([, c]) => c >= 3).map(([w, c]) => `${w}(${c}회)`);
            const canAutoFix = /[가-힣]다\.(?=\s|$)|[~!♡♥★☆^]|[\u{1F300}-\u{1FAFF}]| {2,}/u.test(text);
            const box = document.getElementById('record-issues'); const pv = document.getElementById('record-preview');
            if (!text.trim()) { box.innerHTML = '<p class="text-xs text-slate-400">내용을 입력하면 점검 결과가 나와요.</p>'; pv.classList.add('hidden'); return; }
            if (!issues.length && !repeatedEnds.length) { box.innerHTML = '<p class="text-xs font-semibold text-emerald-600 dark:text-emerald-400"><i class="fa-solid fa-circle-check"></i> 발견된 문제가 없어요.</p>'; pv.classList.add('hidden'); return; }
            const grouped = {}; issues.forEach(f => { const k = f.rule.msg; (grouped[k] = grouped[k] || { rule: f.rule, words: new Set() }).words.add(f.text.trim() || '(공백)'); });
            if (repeatedEnds.length) {
                grouped['__repeat__'] = { rule: { level: '주의', msg: '같은 서술어 맺음이 3회 이상 반복되었어요. 다양한 표현으로 바꾸어 보세요.' }, words: new Set(repeatedEnds) };
            }
            const fixBtnHTML = canAutoFix ? `<div class="pt-1"><button type="button" data-act="autoFixRecordText" class="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>원클릭 자동 교정 (연속 공백·특수문자·'~다.' 어미 정리)</button></div>` : '';
            box.innerHTML = Object.values(grouped).map(g => `<div class="flex items-start gap-2 text-xs"><span class="shrink-0 px-2 py-0.5 rounded-md font-bold ${g.rule.level === '금지' ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300' : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'}">${g.rule.level}</span><span class="text-slate-700 dark:text-slate-200">${escapeHTML(g.rule.msg)} <span class="text-slate-400">— ${escapeHTML([...g.words].slice(0, 5).join(', '))}</span></span></div>`).join('') + fixBtnHTML;
            if (!issues.length) { pv.classList.add('hidden'); return; }
            let html = '', pos = 0;
            issues.forEach(f => { html += escapeHTML(text.slice(pos, f.start)) + `<mark class="${f.rule.level === '금지' ? 'bg-rose-200 dark:bg-rose-800' : 'bg-amber-200 dark:bg-amber-700'} text-inherit rounded px-0.5">${escapeHTML(f.text)}</mark>`; pos = f.end; });
            pv.innerHTML = html + escapeHTML(text.slice(pos)); pv.classList.remove('hidden');
        }
        function autoFixRecordText() {
            const el = document.getElementById('record-editor'); if (!el || !el.value) return;
            let t = el.value;
            t = t.replace(/[~!♡♥★☆^]|[\u{1F300}-\u{1FAFF}]/gu, '');
            t = t.replace(/했다\.(?=\s|$)/g, '함.')
                 .replace(/하였다\.(?=\s|$)/g, '함.')
                 .replace(/이다\.(?=\s|$)/g, '임.')
                 .replace(/있다\.(?=\s|$)/g, '있음.')
                 .replace(/없다\.(?=\s|$)/g, '없음.')
                 .replace(/보인다\.(?=\s|$)/g, '보임.')
                 .replace(/보였다\.(?=\s|$)/g, '보임.')
                 .replace(/돋보인다\.(?=\s|$)/g, '돋보임.')
                 .replace(/돋보였다\.(?=\s|$)/g, '돋보임.')
                 .replace(/되었다\.(?=\s|$)/g, '됨.')
                 .replace(/된다\.(?=\s|$)/g, '됨.')
                 .replace(/높다\.(?=\s|$)/g, '높음.')
                 .replace(/깊다\.(?=\s|$)/g, '깊음.')
                 .replace(/바르다\.(?=\s|$)/g, '바름.')
                 .replace(/뛰어나다\.(?=\s|$)/g, '뛰어남.')
                 .replace(/우수하다\.(?=\s|$)/g, '우수함.')
                 .replace(/성실하다\.(?=\s|$)/g, '성실함.');
            t = t.replace(/ {2,}/g, ' ').trim();
            el.value = t;
            onRecordInput();
            showToast('연속 공백·특수문자·명사형 어미를 자동으로 교정했습니다.');
        }
        function appendPhrase(p) {
            const el = document.getElementById('record-editor'); if (!el) return;
            el.value = el.value.trim() ? `${el.value.replace(/\s+$/, '')} ${p}` : p;
            onRecordInput(); el.focus(); el.scrollTop = el.scrollHeight;
        }
        function clearRecord() { if (!confirm('작성한 내용을 지울까요?')) return; const el = document.getElementById('record-editor'); el.value = ''; onRecordInput(); }
        function setRecordLimit(b) { const all = Storage.get('record_limits', {}); all[recordArea] = b; Storage.set('record_limits', all); updateRecordAnalysis(); }
        function addMyPhrase() {
            const el = document.getElementById('my-phrase-input'); const v = el ? el.value.trim() : ''; if (!v) return;
            const list = Storage.get('record_my_phrases', []); if (list.includes(v)) { showToast('이미 저장된 문장이에요.', 'info'); return; }
            list.push(v); if (!Storage.set('record_my_phrases', list.slice(-100))) return;
            showToast('내 문장을 저장했습니다.'); router.render();
        }
        function removeMyPhrase(i) { const list = Storage.get('record_my_phrases', []); list.splice(i, 1); Storage.set('record_my_phrases', list); router.render(); }
        function shareMyPhrases() {
            const list = Storage.get('record_my_phrases', []);
            if (!list.length) { showToast('공유할 내 문장이 없습니다.', 'info'); return; }
            const code = encodeSharePayload({ type: 'phrases', list });
            copyText('share:' + code, `내 문장 ${list.length}개 공유 코드를 복사했습니다! 동료 선생님께 전달하세요.`);
        }
        function promptImportSharedPhrases() {
            const raw = prompt('동료 선생님께 받은 문장 공유 코드를 붙여넣어 주세요:');
            if (!raw || !raw.trim()) return;
            const decoded = decodeSharePayload(raw.trim());
            if (!decoded || !Array.isArray(decoded.list)) { showToast('유효한 문장 공유 코드가 아닙니다.', 'error'); return; }
            const cur = Storage.get('record_my_phrases', []);
            const merged = [...new Set([...cur, ...decoded.list.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 200))])].slice(-100);
            if (Storage.set('record_my_phrases', merged)) { showToast(`문장 ${merged.length - cur.length}개를 추가했습니다!`); router.render(); }
        }
        // 학기말 마감 점검: 학생 × 영역별 빈 칸·바이트 초과·금지어/주의 표현을 한 표로
        function recordAuditRows() {
            const drafts = getRecordDrafts();
            return getRecordStudents().map(st => ({ student: st, cells: RECORD_AREAS.map(a => {
                const text = drafts[recordDraftKey(a.id, st)] || ''; const bytes = neisBytes(text); const limit = getRecordLimit(a.id);
                const hits = text.trim() ? checkRecord(text) : [];
                const ban = hits.filter(h => h.rule.level === '금지').length, warn = hits.length - ban;
                const status = !text.trim() ? 'empty' : bytes > limit ? 'over' : ban ? 'ban' : warn ? 'warn' : 'ok';
                return { area: a.id, bytes, limit, ban, warn, status };
            }) }));
        }
        function openRecordAudit() {
            if (Vault.isLocked()) { showToast('개인 기록 잠금을 먼저 풀어 주세요.', 'error'); return; }
            captureRecordDraft(); saveRecordDraftNow();
            const rows = recordAuditRows();
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            const label = { empty: ['빈칸', 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'], over: ['바이트 초과', 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200'], ban: ['금지어', 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200'], warn: ['주의 표현', 'bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200'], ok: ['통과', 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200'] };
            const count = k => rows.reduce((n, r) => n + r.cells.filter(x => x.status === k).length, 0);
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">반 전체 생기부 마감 점검</h3>
                        <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">학생 ${rows.length}명 · 통과 ${count('ok')} · 주의 ${count('warn')} · 금지어 ${count('ban')} · 바이트 초과 ${count('over')} · 빈칸 ${count('empty')}</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    ${rows.length ? `<div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700"><table class="w-full text-xs min-w-[460px]">
                        <thead class="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"><tr><th class="p-2 text-left">학생</th>${RECORD_AREAS.map(a => `<th class="p-2 text-left">${({ behavior: '행동특성', subject: '교과 세특', activity: '창체 특기사항' })[a.id] || escapeHTML(a.name)}</th>`).join('')}</tr></thead>
                        <tbody>${rows.map(r => `<tr class="border-t border-slate-100 dark:border-slate-700"><td class="p-2 font-bold text-slate-800 dark:text-slate-100">${escapeHTML(r.student)}</td>${r.cells.map(x => `<td class="p-1.5"><button type="button" data-st="${escapeHTML(r.student)}" data-area="${x.area}" data-on-click="openRecordDraft(this.dataset.st, this.dataset.area)" class="min-h-[40px] w-full text-left px-2 py-1 rounded-lg font-bold ${label[x.status][1]}" title="눌러서 이 칸 고치기">${label[x.status][0]}${x.status === 'over' ? ` ${x.bytes}/${x.limit}` : x.status === 'ban' ? ` ${x.ban}` : x.status === 'warn' ? ` ${x.warn}` : ''}</button></td>`).join('')}</tr>`).join('')}</tbody>
                    </table></div>` : '<p class="text-sm text-slate-600 dark:text-slate-300">학생 명단이 없어요. 학생 명단을 먼저 넣어 주세요.</p>'}
                    <p class="text-[11px] text-slate-500 dark:text-slate-400">칸을 누르면 그 학생의 그 영역으로 이동해요. 금지어·주의는 단순 패턴 점검이므로 최종 판단은 당해 연도 기재요령을 따르세요.</p>
                    <div class="flex justify-end gap-2"><button type="button" data-act="printRecordAudit" class="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"><i class="fa-solid fa-print"></i> 점검표 인쇄</button></div>
                </div>`;
            m.classList.remove('hidden');
        }
        function printRecordAudit() {
            const rows = recordAuditRows(); const name = { empty: '빈칸', over: '초과', ban: '금지어', warn: '주의', ok: '○' };
            printHTML(`<h1>생기부 마감 점검표</h1><p style="font-size:10pt;margin:0 0 4mm">${escapeHTML(getSettings().className || '')} · ${ymd(new Date())}</p><table style="width:100%;border-collapse:collapse;font-size:10pt" border="1" cellpadding="4"><thead><tr><th>학생</th>${RECORD_AREAS.map(a => `<th>${escapeHTML(a.name)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td>${escapeHTML(r.student)}</td>${r.cells.map(x => `<td style="text-align:center">${name[x.status]}${x.status === 'over' ? ` (${x.bytes}/${x.limit})` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        }
        function exportRecordsCSV() {
            captureRecordDraft(); saveRecordDraftNow();
            const drafts = getRecordDrafts();
            const students = getRecordStudents();
            // 엑셀이 =,+,-,@로 시작하는 칸을 수식으로 실행하지 않도록 앞에 '를 붙임
            const csvCell = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
            const rows = [['번호', '학생명', '행동특성 및 종합의견', '행발 바이트', '교과 세부능력 및 특기사항', '세특 바이트', '창의적 체험활동 특기사항', '창체 바이트']];
            if (RECORD_AREAS.some(a => (drafts[a.id] || '').trim())) {
                const b = drafts.behavior || '', s = drafts.subject || '', ac = drafts.activity || '';
                rows.push(['-', '(공통 연습장)', b, neisBytes(b), s, neisBytes(s), ac, neisBytes(ac)]);
            }
            students.forEach((st, idx) => {
                const b = drafts[recordDraftKey('behavior', st)] || '';
                const s = drafts[recordDraftKey('subject', st)] || '';
                const ac = drafts[recordDraftKey('activity', st)] || '';
                rows.push([String(idx + 1), st, b, neisBytes(b), s, neisBytes(s), ac, neisBytes(ac)]);
            });
            if (rows.length <= 1) { showToast('내보낼 학생 명단이나 작성된 생기부 초안이 없습니다.', 'error'); return; }
            const csv = '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
            const s = getSettings();
            downloadFile(`생기부초안_${s.className ? s.className + '_' : ''}${ymd(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
            showToast('엑셀(CSV) 파일을 저장했습니다. 나이스 업로드 참고용으로 활용하세요!', 'success');
        }

        // ====================================================
        // 8. 상담 기록장 (기기 안에만 저장 · 암호화 백업)
        // ====================================================
        const COUNSEL_WHO = ['학부모', '학생', '보호자(조부모 등)', '기타'];
        const COUNSEL_HOW = ['대면', '전화', '온라인(화상)', '문자·메시지'];
        let counselEditId = null;
        const counselFilter = { student: '', q: '', pending: false };
        let counselSchedule = null;

        function getCounsel() { const l = Storage.get('counsel_records', []); return Array.isArray(l) ? l : []; }
        function saveCounsel(list) { return Storage.set('counsel_records', list); }
        // ---------- 출결 증빙 체크 (학생별 결석 종류·기간 → 받아야 할 서류·마감, 받음 체크, 누락 목록) ----------
        function getAttendance() { const v = Storage.get('attendance_evidence', []); return Array.isArray(v) ? v.filter(validAttendanceRecord) : []; }
        function attendanceDue(r) {
            const date = parseYMD(r.kind === 'sick' ? r.from : r.to);
            date.setDate(date.getDate() + (ATT_KINDS[r.kind]?.days || 5));
            return date;
        }
        function attendancePending() {
            const today = new Date(); today.setHours(0, 0, 0, 0);
            return getAttendance().filter(r => !r.received).map(r => ({ ...r, due: attendanceDue(r), left: Math.round((attendanceDue(r) - today) / 86400000) })).sort((a, b) => a.due - b.due);
        }
        function renderAttendance(container) {
            if (Vault.isLocked()) { container.innerHTML = vaultLockHTML('출결 증빙') + FOOTER_HTML; setTimeout(() => document.getElementById('vault-pw')?.focus(), 30); return; }
            const all = getAttendance(); const pending = attendancePending();
            const late = pending.filter(r => r.left < 0).length;
            const names = parseNameList(Storage.get('class_names', ''));
            const field = 'w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm outline-none mt-1';
            const today = ymd(new Date());
            const fmt = s => { const d = parseYMD(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
            const row = r => {
                const due = attendanceDue(r); const left = Math.round((due - parseYMD(today)) / 86400000);
                return `<li class="p-3 rounded-xl border ${r.received ? 'border-slate-200 dark:border-slate-700 opacity-70' : left < 0 ? 'border-rose-300 dark:border-rose-700' : 'border-slate-200 dark:border-slate-700'} bg-white dark:bg-slate-800 flex flex-wrap items-start gap-3">
                    <input type="checkbox" ${r.received ? 'checked' : ''} data-id="${escapeHTML(r.id)}" data-on-change="toggleAttendanceReceived(this.dataset.id)" aria-label="${escapeHTML(r.student)} 서류 받음" class="w-5 h-5 mt-0.5 shrink-0 accent-emerald-600 cursor-pointer">
                    <div class="flex-1 min-w-0">
                        <p class="text-sm font-bold text-slate-900 dark:text-white">${escapeHTML(r.student)} <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">${escapeHTML(ATT_KINDS[r.kind].label)} · ${fmt(r.from)}${r.to !== r.from ? `~${fmt(r.to)}` : ''}</span></p>
                        <p class="text-xs text-slate-600 dark:text-slate-300 mt-0.5">${escapeHTML(ATT_KINDS[r.kind].docs)}</p>
                    </div>
                    <span class="shrink-0 text-xs font-bold ${r.received ? 'text-emerald-700 dark:text-emerald-300' : left < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-600 dark:text-slate-300'}">${r.received ? '받음' : left < 0 ? `${-left}일 지남` : left === 0 ? '오늘 마감' : `마감 D-${left}`}</span>
                    <button type="button" data-id="${escapeHTML(r.id)}" data-act="deleteAttendance" data-arg-key="id" aria-label="삭제" class="min-h-[40px] shrink-0 text-slate-500 hover:text-rose-600"><i class="fa-solid fa-trash"></i></button>
                </li>`;
            };
            const sorted = [...all].sort((a, b) => (a.received - b.received) || (attendanceDue(a) - attendanceDue(b)));
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white flex flex-wrap items-center gap-x-2 gap-y-1">출결 증빙 체크 ${saveBadgeHTML(['attendance_evidence'])}</h2><p class="text-sm text-slate-500 dark:text-slate-400">결석 종류를 고르면 받아야 할 서류와 마감을 알려 주고, 받았는지 체크해 학기말 누락을 막아요.</p></div>
                    <details class="privacy-note rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
                        <summary class="min-h-[44px] px-4 flex items-center gap-2 cursor-pointer list-none text-sm font-bold"><i class="fa-solid fa-lock" aria-hidden="true"></i>이 기기에만 저장돼요${Vault.state === 'unlocked' ? ' · 잠금 켜짐' : ''}<span class="ml-auto text-xs font-normal">자세히 ▾</span></summary>
                        <div class="px-4 pb-4">학생 이름과 결석 기록은 서버로 보내지 않고 <b>이 기기에만</b> 저장돼요. ${Vault.state === 'unlocked' ? '<b>개인 기록 잠금</b>으로 암호화되어 있어요.' : `<button type="button" data-nav="mybox" data-nav-param="vault" class="min-h-[40px] font-bold underline">나의 교직함 › 개인 기록 잠금</button>을 켜면 비밀번호로 암호화돼요.`} 서류 마감(결석 후 며칠 이내)은 일반적인 기준이며 <b>학교 학업성적관리규정</b>을 따르세요. 공식 출결 처리는 나이스에서 합니다.</div>
                    </details>
                    <div class="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-3">
                        <h3 class="text-sm font-bold text-slate-900 dark:text-white">결석 기록 추가</h3>
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <label class="text-xs font-bold text-slate-600 dark:text-slate-300">학생<input id="att-student" list="att-names" maxlength="30" placeholder="이름" class="${field}"><datalist id="att-names">${names.map(n => `<option value="${escapeHTML(n)}">`).join('')}</datalist></label>
                            <label class="text-xs font-bold text-slate-600 dark:text-slate-300">종류<select id="att-kind" data-on-change="showAttendanceDocs(this.value)" class="${field}">${Object.entries(ATT_KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
                            <label class="text-xs font-bold text-slate-600 dark:text-slate-300">시작일<input id="att-from" type="date" value="${today}" class="${field}"></label>
                            <label class="text-xs font-bold text-slate-600 dark:text-slate-300">종료일<input id="att-to" type="date" value="${today}" class="${field}"></label>
                        </div>
                        <p class="text-xs text-slate-600 dark:text-slate-300"><b>받을 서류:</b> <span id="att-docs">${escapeHTML(ATT_KINDS.sick.docs)}</span></p>
                        <div class="flex justify-end"><button type="button" data-act="addAttendance" class="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold">추가</button></div>
                    </div>
                    <div class="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-sm font-bold text-slate-900 dark:text-white">기록 ${all.length}건 · 서류 안 받음 <span class="${pending.length ? 'text-rose-700 dark:text-rose-300' : ''}">${pending.length}건</span>${late ? ` (마감 지남 ${late}건)` : ''}</h3>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" data-act="copyAttendanceMissing" class="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">누락 목록 복사</button>
                                <button type="button" data-act="clearReceivedAttendance" class="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">받은 기록 정리</button>
                            </div>
                        </div>
                        ${sorted.length ? `<ul class="space-y-2">${sorted.map(row).join('')}</ul>` : '<p class="text-sm text-slate-500 dark:text-slate-400 text-center py-6">아직 기록이 없어요. 결석한 학생이 생기면 위에서 추가하세요.</p>'}
                    </div>
                </div>
            ` + FOOTER_HTML;
        }
        function addAttendance() {
            const student = (document.getElementById('att-student')?.value || '').trim().slice(0, 30);
            const kind = document.getElementById('att-kind')?.value; let from = document.getElementById('att-from')?.value, to = document.getElementById('att-to')?.value;
            if (!student) { showToast('학생 이름을 넣어 주세요.', 'error'); return; }
            if (!validBackupDate(from) || !validBackupDate(to)) { showToast('날짜를 골라 주세요.', 'error'); return; }
            if (to < from) [from, to] = [to, from];
            const list = getAttendance();
            if (list.length >= 500) { showToast('기록이 500건으로 가득 찼어요. 받은 기록을 정리해 주세요.', 'error'); return; }
            list.push({ id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, student, kind, from, to, received: false });
            if (Storage.set('attendance_evidence', list)) { showToast(`${student} 학생 기록을 추가했어요.`); router.render(); }
        }
        function toggleAttendanceReceived(id) {
            const list = getAttendance(); const r = list.find(x => x.id === id); if (!r) return;
            r.received = !r.received;
            if (Storage.set('attendance_evidence', list)) router.render();
        }
        function deleteAttendance(id) {
            const before = getAttendance(); const r = before.find(x => x.id === id);
            if (!Storage.set('attendance_evidence', before.filter(x => x.id !== id))) return; router.render();
            deleteWithUndo(`${r ? r.student + ' 학생 ' : ''}기록을 지웠어요.`, () => { if (!Storage.set('attendance_evidence', before)) return false; if (router.current === 'attendance') router.render(); });
        }
        function clearReceivedAttendance() {
            const list = getAttendance(); const n = list.filter(x => x.received).length;
            if (!n) { showToast('정리할 받은 기록이 없어요.', 'info'); return; }
            if (!confirm(`서류를 받은 기록 ${n}건을 지울까요?`)) return;
            if (Storage.set('attendance_evidence', list.filter(x => !x.received))) router.render();
        }
        function copyAttendanceMissing() {
            const pending = attendancePending();
            if (!pending.length) { showToast('받지 않은 서류가 없어요.', 'success'); return; }
            const fmt = s => { const d = parseYMD(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
            copyText(`[출결 증빙 미제출 ${pending.length}건]\n` + pending.map(r => `- ${r.student} · ${ATT_KINDS[r.kind].label} ${fmt(r.from)}${r.to !== r.from ? `~${fmt(r.to)}` : ''} · ${r.left < 0 ? `${-r.left}일 지남` : `마감 D-${r.left}`}`).join('\n'), '누락 목록을 복사했어요.');
        }
        function counselStudents() { return [...new Set([...parseNameList(Storage.get('class_names', '')), ...getCounsel().map(r => r.student).filter(Boolean)])]; }

        function renderCounsel(container) {
            if (Vault.isLocked()) { container.innerHTML = vaultLockHTML('상담 기록') + FOOTER_HTML; setTimeout(() => document.getElementById('vault-pw')?.focus(), 30); return; }
            const list = getCounsel();
            const editing = counselEditId ? list.find(r => r.id === counselEditId) : null;
            const r = editing || { date: ymd(new Date()), student: '', who: '학부모', how: '대면', topic: '', summary: '', followup: '' };
            const students = counselStudents();
            const field = 'w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm outline-none mt-1';
            const sopt = counselScheduleOpts();
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white flex flex-wrap items-center gap-x-2 gap-y-1">상담 기록장 ${saveBadgeHTML(['counsel_records', 'counsel_schedule_opts'])}</h2><p class="text-sm text-slate-500 dark:text-slate-400">학부모·학생 상담 내용을 기록하고, 상담주간 일정표를 만들어요.</p></div>
                    <details class="privacy-note rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
                        <summary class="min-h-[44px] px-4 flex items-center gap-2 cursor-pointer list-none text-sm font-bold"><i class="fa-solid fa-lock" aria-hidden="true"></i>이 기기에만 저장돼요${Vault.state === 'unlocked' ? ' · 잠금 켜짐' : ''}<span class="ml-auto text-xs font-normal">자세히 ▾</span></summary>
                        <div class="px-4 pb-4">상담 기록은 서버로 전송되지 않고 <b>이 기기의 이 브라우저에만</b> 저장돼요. ${Vault.state === 'unlocked' ? '<b>개인 기록 잠금</b>으로 비밀번호 암호화되어 있어요. ' : `비밀번호로 잠가 두려면 <button type="button" data-nav="mybox" data-nav-param="vault" class="underline font-bold">나의 교직함 › 개인 기록 잠금</button>을 켜세요. `}공용 PC에서는 쓰지 마시고, 기기를 바꿀 때는 아래 '암호화 백업'으로 옮기세요. 민감한 내용은 학교 공식 상담 기록(나이스 등) 지침을 우선 따르세요.</div>
                    </details>
                    <div class="grid grid-cols-1 lg:grid-cols-5 gap-6">
                        <div class="lg:col-span-2 bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-3 self-start">
                            <h3 class="text-sm font-bold text-slate-900 dark:text-white">${editing ? '상담 기록 수정' : '새 상담 기록'}</h3>
                            <div class="grid grid-cols-2 gap-3">
                                <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">날짜<input id="cs-date" type="date" value="${escapeHTML(r.date)}" class="${field}"></label>
                                <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">학생<input id="cs-student" type="text" list="cs-students" value="${escapeHTML(r.student)}" placeholder="이름" class="${field}"></label>
                                <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">상담 대상<select id="cs-who" class="${field}">${COUNSEL_WHO.map(w => `<option ${w === r.who ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
                                <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">방법<select id="cs-how" class="${field}">${COUNSEL_HOW.map(w => `<option ${w === r.how ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
                            </div>
                            <datalist id="cs-students">${students.map(n => `<option value="${escapeHTML(n)}">`).join('')}</datalist>
                            <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">주제<input id="cs-topic" type="text" maxlength="60" value="${escapeHTML(r.topic)}" placeholder="예: 교우관계, 학습 습관" class="${field}"></label>
                            <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">상담 내용<textarea id="cs-summary" rows="5" class="${field} resize-y" placeholder="주요 내용을 간단히 적어 주세요">${escapeHTML(r.summary)}</textarea></label>
                            <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">후속 조치<input id="cs-followup" type="text" maxlength="120" value="${escapeHTML(r.followup)}" placeholder="예: 2주 뒤 전화로 경과 확인" class="${field}"></label>
                            <div class="flex gap-2 pt-1">
                                <button data-act="saveCounselRecord" class="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl shadow">${editing ? '수정 저장' : '기록 저장'}</button>
                                ${editing ? `<button data-on-click="editCounselRecord(null)" class="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-sm font-bold rounded-xl">취소</button>` : ''}
                            </div>
                        </div>
                        <div class="lg:col-span-3 bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4">
                            <div class="flex flex-wrap gap-2 items-center">
                                <select data-on-change="setCounselFilter('student', this.value)" class="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200" aria-label="학생 선택"><option value="">전체 학생</option>${students.map(n => `<option value="${escapeHTML(n)}" ${counselFilter.student === n ? 'selected' : ''}>${escapeHTML(n)}</option>`).join('')}</select>
                                <input type="search" value="${escapeHTML(counselFilter.q)}" data-on-input="setCounselFilter('q', this.value)" placeholder="내용 검색" class="flex-1 min-w-[120px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none">
                                <label class="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"><input type="checkbox" ${counselFilter.pending ? 'checked' : ''} data-on-change="setCounselFilter('pending', this.checked)" class="w-4 h-4 rounded"> 후속 조치 남은 것만</label>
                            </div>
                            <div id="counsel-list" class="space-y-3"></div>
                        </div>
                    </div>

                    <div class="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4">
                        <h3 class="text-sm font-bold text-slate-900 dark:text-white"><i class="fa-regular fa-calendar-check text-blue-500"></i> 상담주간 일정표 만들기</h3>
                        <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">시작일<input id="sc-from" type="date" value="${sopt.from}" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">종료일<input id="sc-to" type="date" value="${sopt.to}" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">시작 시각<input id="sc-start" type="time" value="${sopt.start}" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">종료 시각<input id="sc-end" type="time" value="${sopt.end}" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">1인당<select id="sc-slot" class="${field}">${[10,15,20,25,30].map(n => `<option value="${n}" ${sopt.slot === n ? 'selected' : ''}>${n}분</option>`).join('')}</select></label>
                        </div>
                        <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">상담 신청 학생 <span class="font-normal whitespace-nowrap">(신청순 배정 · 비우면 명단 전체)</span><textarea id="sc-names" rows="2" class="${field} resize-y" placeholder="예: 김학생, 이학생">${escapeHTML(sopt.names)}</textarea></label>
                        <div class="flex flex-wrap gap-2"><button data-act="makeCounselSchedule" class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl shadow">일정표 만들기</button><span class="text-[11px] text-slate-400 self-center">주말은 자동으로 빠져요.</span></div>
                        <div id="counsel-schedule"></div>
                    </div>

                    <div class="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-3">
                        <h3 class="text-sm font-bold text-slate-900 dark:text-white"><i class="fa-solid fa-key text-emerald-500"></i> 상담 기록 암호화 백업</h3>
                        <p class="text-xs text-slate-500 dark:text-slate-400">비밀번호로 잠근 파일(AES-256)로 저장해요. <b>비밀번호를 잊으면 누구도 복구할 수 없어요.</b></p>
                        <div class="flex flex-wrap gap-2 items-center">
                            <input id="cs-pw" type="password" autocomplete="new-password" placeholder="비밀번호 (8자 이상)" class="w-full sm:w-64 min-w-0 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 outline-none">
                            <button data-act="exportCounselEncrypted" class="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl"><i class="fa-solid fa-lock"></i> 암호화 백업 받기</button>
                            <label class="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl cursor-pointer"><i class="fa-solid fa-unlock"></i> 백업 불러오기<input type="file" accept=".json,application/json" data-on-change="importCounselEncrypted(event)" class="hidden"></label>
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
            updateCounselList();
            if (counselSchedule) renderCounselSchedule();
        }

        function updateCounselList() {
            const box = document.getElementById('counsel-list'); if (!box) return;
            const q = counselFilter.q.trim().toLowerCase();
            const list = getCounsel().filter(r => (!counselFilter.student || r.student === counselFilter.student) && (!counselFilter.pending || (r.followup && !r.done)) && (!q || `${r.student} ${r.topic} ${r.summary} ${r.followup}`.toLowerCase().includes(q)))
                .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || ''));
            if (!list.length) { box.innerHTML = `<p class="text-xs text-slate-400 dark:text-slate-500 py-8 text-center">${getCounsel().length ? '조건에 맞는 기록이 없어요.' : '아직 상담 기록이 없어요. “새 상담 기록”에서 첫 기록을 남겨 보세요.'}</p>`; return; }
            box.innerHTML = `<p class="text-xs text-slate-400">${list.length}건</p>` + list.map(r => `
                <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-2 text-xs"><span class="font-bold text-slate-900 dark:text-white text-sm">${escapeHTML(r.student || '(이름 없음)')}</span><span class="text-slate-400">${escapeHTML(koreanDate(parseYMD(r.date)))}</span><span class="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-semibold">${escapeHTML(r.who)} · ${escapeHTML(r.how)}</span>${r.topic ? `<span class="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold">${escapeHTML(r.topic)}</span>` : ''}</div>
                        <div class="flex gap-1 text-slate-400"><button data-on-click="editCounselRecord('${r.id}'); scrollViewTop()" class="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:text-blue-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="수정"><i class="fa-solid fa-pen"></i></button><button data-on-click="deleteCounselRecord('${r.id}')" class="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="삭제"><i class="fa-solid fa-trash"></i></button></div>
                    </div>
                    ${r.summary ? `<p class="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">${escapeHTML(r.summary)}</p>` : ''}
                    ${r.followup ? `<label class="flex items-center gap-2 text-xs cursor-pointer ${r.done ? 'text-slate-400 line-through' : 'text-amber-700 dark:text-amber-300 font-semibold'}"><input type="checkbox" ${r.done ? 'checked' : ''} data-on-change="toggleCounselDone('${r.id}')" class="w-4 h-4 rounded"> 후속 조치: ${escapeHTML(r.followup)}</label>` : ''}
                </div>`).join('');
        }
        function saveCounselRecord() {
            const v = id => document.getElementById(id).value;
            const rawDate = v('cs-date');
            const rec = { date: rawDate && !isNaN(parseYMD(rawDate)) ? rawDate : ymd(new Date()), student: v('cs-student').trim(), who: v('cs-who'), how: v('cs-how'), topic: v('cs-topic').trim(), summary: v('cs-summary').trim(), followup: v('cs-followup').trim() };
            if (!rec.student) { showToast('학생 이름을 입력해 주세요.', 'error'); return; }
            if (!rec.summary && !rec.topic) { showToast('주제나 상담 내용을 입력해 주세요.', 'error'); return; }
            const list = getCounsel();
            if (counselEditId) { const i = list.findIndex(r => r.id === counselEditId); if (i >= 0) list[i] = { ...list[i], ...rec }; }
            else list.push({ id: 'cs_' + Date.now() + Math.random().toString(36).slice(2, 6), done: false, ...rec });
            if (!saveCounsel(list)) return;
            showToast(counselEditId ? '수정했습니다.' : '상담 기록을 저장했습니다.'); counselEditId = null; router.render();
        }
        function deleteCounselRecord(id) {
            const before = getCounsel();
            if (!saveCounsel(before.filter(r => r.id !== id))) return; if (counselEditId === id) counselEditId = null; router.render();
            deleteWithUndo('상담 기록을 지웠어요.', () => { if (!saveCounsel(before)) return false; if (router.current === 'counsel') router.render(); });
        }
        function toggleCounselDone(id) { const list = getCounsel(); const r = list.find(x => x.id === id); if (r) { r.done = !r.done; if (!saveCounsel(list)) return; } updateCounselList(); }

        function counselScheduleOpts() {
            // 기본값: 다가오는 월요일부터 그 주 금요일까지 (오늘이 평일이면 오늘부터 그 주 금요일까지)
            const today = new Date(); const dow = today.getDay();
            const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (dow === 0 ? 1 : dow === 6 ? 2 : 0));
            const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + (5 - from.getDay()));
            const def = { from: ymd(from), to: ymd(to), start: '14:30', end: '16:30', slot: 20, names: '' };
            return { ...def, ...Storage.get('counsel_schedule_opts', {}) };
        }
        function makeCounselSchedule() {
            const v = id => document.getElementById(id).value;
            const o = { from: v('sc-from'), to: v('sc-to'), start: v('sc-start'), end: v('sc-end'), slot: Number(v('sc-slot')) || 20, names: v('sc-names') };
            const from = parseYMD(o.from), to = parseYMD(o.to); const s = toMin(o.start), e = toMin(o.end);
            if (isNaN(from) || isNaN(to) || !(to >= from) || !/^\d{2}:\d{2}$/.test(o.start) || !/^\d{2}:\d{2}$/.test(o.end) || !(e > s)) { showToast('날짜·시간 범위를 확인해 주세요.', 'error'); return; }
            Storage.set('counsel_schedule_opts', o);
            const names = parseNameList(o.names).length ? parseNameList(o.names) : parseNameList(Storage.get('class_names', ''));
            if (!names.length) { showToast('상담할 학생 이름을 입력해 주세요.', 'error'); return; }
            const slots = [];
            for (let d = new Date(from); d <= to && slots.length < 500; d.setDate(d.getDate() + 1)) {
                if (d.getDay() === 0 || d.getDay() === 6) continue;
                for (let t = s; t + o.slot <= e; t += o.slot) slots.push({ date: ymd(d), time: `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}~${pad2(Math.floor((t + o.slot) / 60))}:${pad2((t + o.slot) % 60)}` });
            }
            counselSchedule = { rows: names.slice(0, slots.length).map((n, i) => ({ ...slots[i], name: n })), left: names.slice(slots.length), free: Math.max(0, slots.length - names.length) };
            renderCounselSchedule();
            if (counselSchedule.left.length) showToast(`시간이 부족해 ${counselSchedule.left.length}명을 배정하지 못했어요.`, 'error');
        }
        function renderCounselSchedule() {
            const box = document.getElementById('counsel-schedule'); if (!box || !counselSchedule) return;
            const { rows, left, free } = counselSchedule;
            box.innerHTML = `
                <div class="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
                    <table class="w-full text-sm"><thead class="bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400"><tr><th class="p-2 text-left">날짜</th><th class="p-2 text-left">시간</th><th class="p-2 text-left">학생</th></tr></thead>
                    <tbody>${rows.map(r => `<tr class="border-t border-slate-100 dark:border-slate-700 text-slate-700 dark:text-slate-200"><td class="p-2">${escapeHTML(koreanDate(parseYMD(r.date)))}</td><td class="p-2 tabular-nums">${r.time}</td><td class="p-2 font-semibold">${escapeHTML(r.name)}</td></tr>`).join('')}</tbody></table>
                </div>
                <p class="text-xs mt-2 ${left.length ? 'text-rose-500 font-bold' : 'text-slate-400'}">${left.length ? `배정 못 한 학생: ${escapeHTML(left.join(', '))}` : `모두 배정했어요${free ? ` (빈 시간 ${free}칸)` : ''}.`}</p>
                <div class="flex gap-2 mt-3"><button data-act="copyCounselSchedule" class="px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl"><i class="fa-regular fa-copy"></i> 알림장용 복사</button><button data-act="printCounselSchedule" class="px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl"><i class="fa-solid fa-print"></i> 인쇄</button></div>`;
        }
        function copyCounselSchedule() {
            if (!counselSchedule) return; const s = getSettings();
            const text = `[${s.className ? s.className + ' ' : ''}학부모 상담 일정 안내]\n` + counselSchedule.rows.map(r => `${koreanDate(parseYMD(r.date))} ${r.time} ${r.name}`).join('\n') + '\n\n시간 변경이 필요하시면 미리 연락 부탁드립니다.';
            const htmlTable = `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:'Malgun Gothic',sans-serif;font-size:11pt"><thead><tr style="background:#f1f5f9"><th>상담 일자</th><th>시간</th><th>학생명</th></tr></thead><tbody>${counselSchedule.rows.map(r => `<tr><td>${escapeHTML(koreanDate(parseYMD(r.date)))}</td><td align="center">${escapeHTML(r.time)}</td><td align="center"><b>${escapeHTML(r.name)}</b></td></tr>`).join('')}</tbody></table>`;
            copyRichTable(text, htmlTable, '일정표(한글·엑셀 표 서식 포함)를 복사했습니다.');
        }
        function printCounselSchedule() {
            if (!counselSchedule) return; const s = getSettings();
            printHTML(`<div class="pl-table"><h1>${escapeHTML(s.className ? s.className + ' ' : '')}학부모 상담 일정</h1><table><thead><tr><th>날짜</th><th>시간</th><th>학생</th></tr></thead><tbody>${counselSchedule.rows.map(r => `<tr><td>${escapeHTML(koreanDate(parseYMD(r.date)))}</td><td>${r.time}</td><td>${escapeHTML(r.name)}</td></tr>`).join('')}</tbody></table></div>`);
        }

        // --- 암호화 (Web Crypto: PBKDF2-SHA256 → AES-GCM 256) ---
        function bufToB64(buf) { const bytes = new Uint8Array(buf); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
        function b64ToBuf(b64) { const s = atob(b64); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
        async function deriveKey(pw, salt, iterations) {
            const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
            return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        }
        function cryptoReady() { if (window.crypto && crypto.subtle) return true; showToast('이 환경에서는 암호화를 쓸 수 없어요. https 주소(깃허브 페이지)에서 열어 주세요.', 'error'); return false; }
        async function exportCounselEncrypted() {
            const pw = document.getElementById('cs-pw').value;
            if (pw.length < 8) { showToast('비밀번호를 8자 이상 입력해 주세요.', 'error'); return; }
            if (!getCounsel().length) { showToast('백업할 상담 기록이 없어요.', 'info'); return; }
            if (!cryptoReady()) return;
            try {
                const iterations = 250000; const salt = crypto.getRandomValues(new Uint8Array(16)); const iv = crypto.getRandomValues(new Uint8Array(12));
                const key = await deriveKey(pw, salt, iterations);
                const plain = new TextEncoder().encode(JSON.stringify({ records: getCounsel(), exportedAt: new Date().toISOString() }));
                const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
                downloadFile(`상담기록_암호화_${ymd(new Date())}.json`, JSON.stringify({ app: 'gyojik-baekseo-1000', type: 'counsel-encrypted', v: 1, kdf: 'PBKDF2-SHA256', iterations, salt: bufToB64(salt), iv: bufToB64(iv), data: bufToB64(ct) }), 'application/json');
                showToast('암호화 백업 파일을 저장했습니다.');
            } catch (e) { showToast('암호화 중 오류가 발생했습니다.', 'error'); }
        }
        async function importCounselEncrypted(e) {
            const f = e.target.files[0]; e.target.value = ''; if (!f) return;
            const pw = document.getElementById('cs-pw').value;
            if (!pw) { showToast('백업할 때 쓴 비밀번호를 먼저 입력해 주세요.', 'error'); return; }
            if (!cryptoReady()) return;
            try {
                const env = JSON.parse(await f.text());
                if (!env || env.type !== 'counsel-encrypted') { showToast('상담 기록 암호화 백업 파일이 아니에요.', 'error'); return; }
                let plain;
                try { const key = await deriveKey(pw, b64ToBuf(env.salt), env.iterations || 250000); plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(env.iv) }, key, b64ToBuf(env.data)); }
                catch (err) { showToast('비밀번호가 틀렸거나 파일이 손상되었어요.', 'error'); return; }
                const payload = JSON.parse(new TextDecoder().decode(plain));
                const incoming = Array.isArray(payload.records) ? payload.records : [];
                const map = new Map(getCounsel().map(r => [r.id, r])); incoming.forEach(r => { if (r && r.id) map.set(r.id, r); });
                if (!saveCounsel([...map.values()])) return;
                showToast(`상담 기록 ${incoming.length}건을 불러왔습니다.`); router.render();
            } catch (err) { showToast('파일을 읽을 수 없어요.', 'error'); }
        }
