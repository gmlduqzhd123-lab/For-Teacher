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
                    <div class="flex items-center gap-3"><span class="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 flex items-center justify-center text-lg"><i class="fa-solid fa-lock"></i></span>
                    <div><h2 class="text-lg font-black text-slate-900 dark:text-white">개인 기록이 잠겨 있어요</h2><p class="text-xs text-slate-500 dark:text-slate-400">${where}은(는) 암호화되어 이 기기에 저장되어 있습니다.</p></div></div>
                    <label class="block text-xs font-bold text-slate-600 dark:text-slate-300">잠금 비밀번호<input id="vault-pw" type="password" autocomplete="current-password" class="mt-1 w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm" data-on-keydown="unlockVaultOnEnter(event)"></label>
                    <p id="vault-msg" class="text-xs text-rose-600 min-h-[1rem]" aria-live="polite"></p>
                    <button type="button" data-act="unlockVaultFromForm" class="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold">잠금 풀기</button>
                    <p class="text-xs text-slate-400 dark:text-slate-500">15분 동안 쓰지 않거나 화면을 새로 열면 다시 잠깁니다. 비밀번호를 잊으면 나의 교직함 › 개인 기록 잠금에서 보호 저장소를 초기화할 수 있지만, 잠긴 기록은 되살릴 수 없습니다.</p>
                </div>`;
        }
        // 학급 명단까지 잠겨 있을 때 학급 도구·물어볼 것 노트에 보이는 작은 잠금 풀기
        function namesLockHTML(what) {
            return `
                <form class="p-4 rounded-2xl bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800/50 space-y-2" data-on-submit="event.preventDefault(); unlockVaultFromForm()">
                    <p class="text-sm font-bold text-blue-900 dark:text-blue-100"><i class="fa-solid fa-lock mr-1.5" aria-hidden="true"></i>${escapeHTML(what)} 잠겨 있어요</p>
                    <div class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2"><label class="sr-only" for="vault-pw">잠금 비밀번호</label><input id="vault-pw" type="password" autocomplete="current-password" placeholder="잠금 비밀번호" class="w-full min-w-0 min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"><button type="submit" class="min-h-[44px] px-4 rounded-xl bg-blue-600 text-white text-sm font-bold">잠금 풀기</button></div>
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
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-lock text-blue-500"></i> 개인 기록 잠금</h3>
                            <span class="text-xs font-bold px-2.5 py-1 rounded-lg ${st === 'unlocked' ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300' : st === 'locked' ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">${st === 'unlocked' ? '보호 중 · 열림' : st === 'locked' ? '보호 중 · 잠김' : st === 'unavailable' ? '이 브라우저에서 사용 불가' : '꺼짐'}</span>
                        </div>
                        <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">상담 기록, 상담주간 일정(학생·학부모 이름), 생기부 초안, 출결 증빙을 비밀번호로 암호화해 저장합니다. 암호화 사본을 다시 읽어 확인한 다음에만 암호화되지 않은 원래 기록을 지웁니다. 잠긴 동안에는 두 도구를 열 때 비밀번호가 필요하고, 일반 백업에는 이 기록이 들어가지 않습니다(통합 암호화 백업에는 포함).</p>
                        ${st === 'off' ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">새 비밀번호 (8자 이상)<input id="vault-new-pw" type="password" autocomplete="new-password" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">비밀번호 확인<input id="vault-new-pw2" type="password" autocomplete="new-password" class="${field}"></label>
                        </div>
                        <label class="flex items-start gap-2.5 min-h-[44px] text-sm text-slate-700 dark:text-slate-200 cursor-pointer"><input id="vault-new-wide" type="checkbox" class="w-5 h-5 mt-0.5 shrink-0 accent-blue-600"><span><b>학급 명단·자리 배치·물어볼 것 노트도 잠그기</b><span class="block text-xs text-slate-600 dark:text-slate-300">여러 사람이 쓰는 교실 컴퓨터라면 켜세요. 잠금을 풀어야 발표자 뽑기와 자리 배치를 쓸 수 있어요.</span></span></label>
                        <button type="button" data-act="enableVaultFromForm" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">잠금 켜기</button>` : ''}
                        ${st === 'unlocked' ? `<label class="flex items-start gap-2.5 min-h-[44px] text-sm text-slate-700 dark:text-slate-200 cursor-pointer"><input type="checkbox" ${Vault.wide ? 'checked' : ''} data-on-change="toggleVaultWide(this.checked)" class="w-5 h-5 mt-0.5 shrink-0 accent-blue-600"><span><b>학급 명단·자리 배치·물어볼 것 노트도 잠그기</b><span class="block text-xs text-slate-600 dark:text-slate-300">여러 사람이 쓰는 교실 컴퓨터라면 켜세요. 잠금을 풀어야 발표자 뽑기와 자리 배치를 쓸 수 있어요.</span></span></label>` : ''}
                        ${st === 'unlocked' ? `<div class="flex flex-wrap gap-2"><button type="button" data-on-click="Vault.lock('개인 기록을 잠갔습니다.')" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">지금 잠그기</button><button type="button" data-act="disableVaultFromUi" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">보호 끄기</button></div>` : ''}
                        ${st === 'locked' ? `<div class="flex flex-wrap gap-2"><button type="button" data-nav="counsel" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">잠금 풀러 가기</button><button type="button" data-act="resetVaultFromUi" class="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:underline">비밀번호를 잊었어요 (초기화)</button></div>` : ''}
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
            showToast(`${title} · ${body}`, 'info');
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
        function editPeriodRow(i) { ttEditRow = i; rerenderKeepScroll(); document.querySelector('.tt-list .tt-times input')?.focus({ preventScroll: true }); }
        let ttDay = null, ttWeek = false; // 휴대폰: 고른 요일, 한 주 보기
        window.matchMedia('(min-width: 768px)').addEventListener('change', () => { if (router.current === 'timetable') rerenderKeepScroll(); }); // 휴대폰 목록과 PC 표가 서로 다른 값을 보이지 않게
        function setTTDay(di, period = -1) {
            ttWeek = di < 0; if (di >= 0) ttDay = di; ttEditRow = -1; rerenderKeepScroll();
            if (period >= 0) document.getElementById(`tt-${di}-${period}`)?.focus();
        }
        function testBell() { fireBell('test', '알림 테스트', '이렇게 알려 드려요.', getTimetable(), true); }
        function openRecordDraft(student, area) { recordStudent = student; recordArea = area; closeSetupWizard(); router.render(); }
        function showAttendanceDocs(kind) { document.getElementById('att-docs').textContent = ATT_KINDS[kind].docs; }
        let counselFormOpen = false; // 휴대폰: 기록이 있으면 새 기록 칸을 접어 두고 목록부터 보여 줌
        function showCounselForm() { const t = document.getElementById('cs-form-title'); t?.scrollIntoView({ block: 'start', behavior: 'instant' }); t?.focus({ preventScroll: true }); }
        function openCounselForm() { counselFormOpen = true; router.render(); showCounselForm(); }
        function closeCounselForm() { counselFormOpen = false; counselEditId = null; router.render(); }
        function editCounselRecord(id) { counselEditId = id; router.render(); showCounselForm(); }
        function setCounselFilter(key, value) { counselFilter[key] = value; updateCounselList(); }
        function renderTimetable(container) {
            const tt = getTimetable(); const todayIdx = new Date().getDay() - 1;
            const day = ttDay ?? (todayIdx >= 0 && todayIdx < 5 ? todayIdx : 0);
            const cell = (di, i) => escapeHTML((tt.grid[di] || [])[i] || '');
            const times = (p, i) => `<input type="time" class="field-in" value="${escapeHTML(p.start)}" data-on-change="updatePeriod(${i}, 'start', this.value)" aria-label="${i + 1}교시 시작"><span aria-hidden="true">~</span><input type="time" class="field-in" value="${escapeHTML(p.end)}" data-on-change="updatePeriod(${i}, 'end', this.value)" aria-label="${i + 1}교시 끝">`;
            const drop = i => `<button type="button" class="icon-btn" data-on-click="removePeriod(${i})" aria-label="${i + 1}교시 삭제"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>`;
            const sel = (key, val, name) => `<label class="field">${name}<select class="field-in" data-on-change="setTTOption('${key}', Number(this.value))">${[0,1,2,3,5,10].map(n => `<option value="${n}" ${val === n ? 'selected' : ''}>${n ? `${n}분 전` : '끄기'}</option>`).join('')}</select></label>`;
            container.innerHTML = `
                <div class="page animate-fade-in">
                    <div class="page-head"><div><h2>시간표·종 알림</h2><p>시간표를 넣으면 홈에 지금 몇 교시인지 보이고, 수업이 끝나기 전에 알려 드려요.</p></div></div>

                    <div class="now-panel rounded-xl p-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div>
                            <p class="text-sm font-bold text-blue-100 mb-1"><span class="now-clock">--:--</span> · 지금은</p>
                            <p class="now-status-title text-3xl font-extrabold">-</p>
                            <p class="now-status-sub text-sm text-blue-100 mt-1">-</p>
                            <div class="w-full md:w-72 bg-white/20 h-1.5 rounded-full overflow-hidden mt-3"><div class="now-status-bar bg-white h-full transition-all" style="width:0%"></div></div>
                        </div>
                        <button data-act="openPresent" data-arg="clock" class="min-h-[44px] self-start md:self-center px-4 py-2.5 bg-white/15 hover:bg-white/25 rounded-xl text-sm font-bold"><i class="fa-solid fa-expand"></i> 전체 화면</button>
                    </div>

                    <section class="sec">
                        <div class="sec-head"><h3>주간 시간표</h3>
                            <div class="btn-row"><button type="button" class="ui-btn" data-act="addPeriod">교시 추가</button><button type="button" class="ui-btn" data-act="resetPeriods">기본 시간으로</button><button type="button" class="ui-btn" data-act="printTimetable">인쇄</button></div>
                        </div>
                        <div class="tt-days" role="group" aria-label="요일 고르기">${TT_DAYS.map((d, di) => `<button type="button" class="cat-btn" aria-pressed="${!ttWeek && di === day}" data-on-click="setTTDay(${di})">${d}${di === todayIdx ? '<span class="sr-only"> 오늘</span>' : ''}</button>`).join('')}<button type="button" class="cat-btn" aria-pressed="${ttWeek}" data-on-click="setTTDay(-1)">한 주</button></div>
                        ${ttWeek ? '' : `<ul class="tt-list" aria-label="${TT_DAYS[day]}요일 시간표">${tt.periods.map((p, i) => `
                            <li><label for="tt-${day}-${i}">${i + 1}교시</label><input type="text" id="tt-${day}-${i}" class="field-in" maxlength="12" enterkeyhint="next" value="${cell(day, i)}" data-on-input="updateSubject(${day}, ${i}, this.value)" placeholder="과목">${drop(i)}
                                ${ttEditRow === i ? `<div class="tt-times">${times(p, i)}</div>` : `<button type="button" class="tt-when" data-on-click="editPeriodRow(${i})" aria-label="${i + 1}교시 시간 고치기, 지금 ${escapeHTML(p.start)}부터 ${escapeHTML(p.end)}까지">${escapeHTML(p.start)}~${escapeHTML(p.end)} 고치기</button>`}</li>`).join('')}</ul>`}
                        <div class="tt-week${ttWeek ? ' is-shown' : ''}">
                            <table><thead><tr><th scope="col">교시</th><th scope="col" class="tt-pc">시간</th>${TT_DAYS.map((d, di) => `<th scope="col"${di === todayIdx ? ' class="is-today"' : ''}>${d}${di === todayIdx ? '<span class="tt-pc"> (오늘)</span>' : ''}</th>`).join('')}<th class="tt-pc"><span class="sr-only">삭제</span></th></tr></thead>
                                <tbody>${tt.periods.map((p, i) => `
                                    <tr><th scope="row">${i + 1}</th><td class="tt-pc"><div class="tt-times">${times(p, i)}</div></td>
                                        ${TT_DAYS.map((d, di) => `<td><input type="text" class="field-in tt-pc" maxlength="12" value="${cell(di, i)}" data-on-input="updateSubject(${di}, ${i}, this.value)" placeholder="-" aria-label="${d}요일 ${i + 1}교시 과목"><button type="button" class="tt-cell" data-on-click="setTTDay(${di}, ${i})" aria-label="${d}요일 ${i + 1}교시 ${cell(di, i) || '비어 있음'}, 눌러서 고치기">${cell(di, i) || '·'}</button></td>`).join('')}
                                        <td class="tt-pc">${drop(i)}</td></tr>`).join('')}
                                </tbody></table>
                        </div>
                    </section>

                    <section class="sec">
                        <h3>종 알림</h3>
                        <div class="field-row">${sel('alertEnd', tt.alertEnd, '수업 끝나기')}${sel('alertStart', tt.alertStart, '수업 시작')}</div>
                        <div class="btn-row"><label class="check"><input type="checkbox" ${tt.sound ? 'checked' : ''} data-on-change="setTTOption('sound', this.checked)"> 알림음</label><label class="check"><input type="checkbox" ${tt.notify ? 'checked' : ''} data-on-change="toggleTTNotify(this)"> 기기 알림</label><button type="button" class="ui-btn" data-on-click="testBell()">소리 들어 보기</button></div>
                        <p class="sec-note">이 앱이 열려 있을 때만 울려요. 창을 작게 내려도 되지만, 탭을 닫거나 휴대폰 화면이 꺼지면 울리지 않을 수 있어요. 주말·공휴일과 학사일정에 넣은 방학에는 울리지 않고, 재량휴업일은 우리 학교 팩 일정에 '재량휴업일'로 적으면 함께 쉬어요.</p>
                    </section>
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
                        <button data-act="resetTimer" class="min-h-[40px] ${bigBtn} bg-white/10 hover:bg-white/20">처음으로</button>
                    </div>
                    <p class="text-slate-400 text-sm mt-6">스페이스: 시작/정지 · ↑↓: 1분 더하기/빼기 · R: 처음으로 · Esc: 닫기</p>`;
            } else if (kind === 'pick') {
                const hasNames = getClassNames().length > 0;
                body = `<p class="text-2xl md:text-3xl text-slate-400 font-bold mb-6">오늘의 발표자는?</p>
                    <div id="present-pick" class="font-black text-amber-300 break-all" style="font-size:min(14vw,26vh)">?</div>
                    <div class="flex flex-wrap gap-3 justify-center mt-10">
                        <button data-act="pickRandom" class="min-h-[40px] ${bigBtn} bg-rose-600 hover:bg-rose-500"><i class="fa-solid fa-wand-magic-sparkles"></i> 1명 뽑기</button>
                        <button data-act="resetPicked" class="min-h-[40px] ${bigBtn} bg-white/10 hover:bg-white/20 text-base">기록 초기화</button>
                        ${!hasNames ? `<button data-on-click="closePresent(); openSetupWizard();" class="min-h-[40px] ${bigBtn} bg-blue-600 hover:bg-blue-500 text-base"><i class="fa-solid fa-users mr-1"></i>우리 반 정보 넣기</button>` : ''}
                    </div>
                    <p class="pick-remain text-slate-400 text-base mt-4"></p>
                    <p class="text-slate-500 text-sm mt-4">스페이스·엔터: 뽑기 · Esc: 닫기</p>`;
            } else if (kind === 'seats') {
                if (!Storage.get('seat_result', null)?.names?.length && getClassNames().length > 0) generateSeats();
                const hasNames = getClassNames().length > 0;
                body = `<div class="mb-6 flex flex-wrap items-center gap-4 justify-center"><span class="px-10 sm:px-16 py-2.5 sm:py-3 bg-white/15 rounded-xl text-base sm:text-xl font-bold">교 탁</span><button data-on-click="generateSeats(); openPresent('seats');" class="min-h-[40px] px-4 py-2.5 sm:py-3 bg-blue-600 hover:bg-blue-500 rounded-xl text-xs sm:text-sm font-bold shadow"><i class="fa-solid fa-shuffle mr-1"></i>다시 배치</button>${!hasNames ? `<button data-on-click="closePresent(); openSetupWizard();" class="min-h-[40px] px-4 py-2.5 sm:py-3 bg-blue-600 hover:bg-blue-500 rounded-xl text-xs sm:text-sm font-bold shadow"><i class="fa-solid fa-users mr-1"></i>우리 반 정보 넣기</button>` : ''}</div><div id="present-seats-grid" class="w-full overflow-x-auto">${seatsHTML(Storage.get('seat_result', null), true)}</div>`;
            } else if (kind === 'clock') {
                body = `<div class="now-clock font-black tabular-nums leading-none" style="font-size:min(22vw,34vh)">--:--</div>
                    <p class="now-status-title font-extrabold mt-6" style="font-size:min(8vw,10vh)">-</p>
                    <p class="now-status-sub text-slate-300 mt-2" style="font-size:min(4vw,5vh)">-</p>
                    <div class="w-[min(70vw,720px)] bg-white/15 h-3 rounded-full overflow-hidden mt-8"><div class="now-status-bar bg-blue-400 h-full transition-all" style="width:0%"></div></div>`;
            } else if (kind === 'today') {
                body = presentTodayHTML();
            } else if (kind === 'memo') {
                const note = getSettings().presentNote || '1. 교과서와 필기도구 준비하기\n2. 모둠별로 오늘의 탐구 주제 이야기 나누기\n3. 다 마친 모둠은 조용히 손들기 ';
                body = `<div class="w-[min(92vw,960px)] text-left space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-sm sm:text-lg font-extrabold text-amber-300"><i class="fa-solid fa-chalkboard mr-2"></i>오늘의 활동 · 칠판 안내판 (눌러서 고치세요)</span>
                        <div class="flex items-center gap-2">
                            <button type="button" data-act="toggleTimer" class="min-h-[40px] px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-amber-300 text-sm sm:text-base font-extrabold tabular-nums transition" title="눌러서 타이머 시작·멈춤"><i class="fa-solid fa-stopwatch mr-1"></i><span class="timer-display-text">05:00</span></button>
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
            { id: 'behavior', name: '행동특성 및 종합의견', short: '행동특성' },
            { id: 'subject', name: '교과 세부능력 및 특기사항', short: '교과 세특' },
            { id: 'activity', name: '창의적 체험활동 특기사항', short: '창체' }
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
        let recordArea = 'behavior', bankOpen = null; // 펼쳐 둔 문장 조각 묶음: 처음에는 PC는 모두, 휴대폰은 첫 묶음만
        function keepBankOpen(cat, open) { if (open) bankOpen.add(cat); else bankOpen.delete(cat); }

        // 예전에 번호째 저장된 학생 초안('student:1.강하늘:behavior')은 이름만으로 이어 읽음. 두 글이 서로 다르면 합치지 않고 둘 다 둠
        function getRecordDrafts() {
            const saved = Storage.get('record_drafts', {}), known = parseNameList(Storage.get('class_names', '')), out = { ...saved };
            Object.keys(saved).forEach(key => {
                const [, name, area] = /^student:([^:]*):(.+)$/.exec(key) || []; if (!name) return;
                const now = `student:${studentName(name, known)}:${area}`; if (now === key) return;
                const mine = String(saved[key] || ''), other = String(out[now] || '');
                if (mine.trim() && other.trim() && mine !== other) return;
                out[now] = other.trim() ? other : mine; delete out[key];
            });
            return out;
        }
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
            const students = getRecordStudents(), roster = classRoster();
            const curIdx = recordStudent ? students.indexOf(recordStudent) : -1;
            const prevStudent = curIdx > 0 ? students[curIdx - 1] : '';
            const nextStudent = curIdx >= 0 && curIdx < students.length - 1 ? students[curIdx + 1] : (curIdx === -1 && students.length ? students[0] : '');
            const myPhrases = Storage.get('record_my_phrases', []);
            const bank = { ...PHRASE_BANK, ...(myPhrases.length ? { '내 문장': myPhrases } : {}) };
            const studentCounsel = recordStudent ? getCounsel().filter(r => r.student === recordStudent).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5) : [];
            const written = st => RECORD_AREAS.some(a => (allDrafts[recordDraftKey(a.id, st)] || '').trim());
            const who = recordStudent ? studentLabel(recordStudent, roster) : '공통 연습장';
            if (!bankOpen) bankOpen = new Set(window.matchMedia('(min-width: 1024px)').matches ? Object.keys(bank) : [Object.keys(bank)[0]]);
            const go = (st, label) => `<button type="button" class="ui-btn" ${st ? `data-st="${escapeHTML(st)}" data-act="switchRecordStudent" data-arg-key="st"` : 'disabled'}>${label}</button>`;
            container.innerHTML = `
                <div class="page record-page animate-fade-in">
                    <div class="page-head"><div><h2>생기부 문장 도우미</h2><p>학생마다 문장을 쓰고, 나이스 글자 수와 기재 금지어를 점검해요.</p></div>
                        <div class="btn-row record-all"><button type="button" class="ui-btn" data-act="openRecordAudit">반 전체 마감 점검</button><button type="button" class="ui-btn" data-act="exportRecordsCSV">엑셀로 저장</button><button type="button" class="ui-btn" data-act="openSetupWizard">${classInfoLabel()}</button></div>
                    </div>

                    <section class="sec record-pick">
                        ${students.length ? `<div class="record-who"><label class="field">작성할 학생<select class="field-in" data-on-change="switchRecordStudent(this.value)"><option value="">공통 연습장</option>${students.map(st => `<option value="${escapeHTML(st)}" ${st === recordStudent ? 'selected' : ''}>${escapeHTML(studentLabel(st, roster))}${written(st) ? ' ✓' : ''}</option>`).join('')}</select></label>${go(prevStudent, '이전')}${go(nextStudent, '다음')}</div>
                        <div class="record-chips" role="group" aria-label="작성할 학생"><button type="button" class="cat-btn" aria-pressed="${!recordStudent}" data-act="switchRecordStudent" data-arg="">공통 연습장</button>${students.map(st => `<button type="button" class="cat-btn" aria-pressed="${recordStudent === st}" data-st="${escapeHTML(st)}" data-act="switchRecordStudent" data-arg-key="st">${escapeHTML(studentLabel(st, roster))}${written(st) ? ' ✓' : ''}</button>`).join('')}</div>` : `<p class="sec-note">'우리 반 정보'에 학생 명단을 넣으면 학생마다 따로 쓸 수 있어요. 지금은 공통 연습장이에요.</p>`}
                        <div class="btn-row" role="group" aria-label="영역">${RECORD_AREAS.map(a => `<button type="button" class="cat-btn" aria-pressed="${a.id === area.id}" data-on-click="switchRecordArea('${a.id}')">${a.short}${(allDrafts[recordDraftKey(a.id, recordStudent)] || '').trim() ? ' ✓' : ''}</button>`).join('')}</div>
                    </section>

                    <div class="record-grid">
                        <div class="record-edit">
                            <div class="sec-head"><label for="record-editor">${escapeHTML(who)}<small>${area.name}</small></label>
                                <select class="field-in" data-on-change="setRecordLimit(Number(this.value))" aria-label="글자 수 제한">${RECORD_LIMITS.map(l => `<option value="${l.b}" ${getRecordLimit(area.id) === l.b ? 'selected' : ''}>${l.label}</option>`).join('')}</select></div>
                            <textarea id="record-editor" class="field-in" data-on-input="onRecordInput()" data-on-compositionend="onRecordInput()" placeholder="여기에 쓰거나, 문장 조각을 누르세요.">${escapeHTML(draft)}</textarea>
                            <div class="record-foot"><div><p><span id="record-count"></span> <b id="record-bytes"></b></p><div class="record-meter"><div id="record-bar" style="width:0%"></div></div></div>
                                <button type="button" class="ui-btn-primary" data-on-click="copyFieldValue('record-editor', '복사했어요. 나이스에 붙여 넣으세요.')">복사</button></div>
                        </div>
                        <div class="record-more">
                            <div class="btn-row"><p class="sec-note">${saveBadgeHTML(['record_drafts'])} <span id="record-save-status" aria-live="polite"></span></p><button type="button" class="ui-btn" data-act="clearRecord">지우기</button>${aiButtonHTML('record-editor', 'record')}</div>
                            ${studentCounsel.length ? `<details class="guide-more"><summary>${escapeHTML(bareName(recordStudent))} 학생 상담 기록 ${studentCounsel.length}건 보기</summary>${studentCounsel.map(c => `<p class="record-counsel"><b>${escapeHTML(c.date || '')}</b> ${escapeHTML([c.topic, c.summary].filter(Boolean).join(' — '))}</p>`).join('')}</details>` : ''}
                        </div>
                        <section class="sec record-bank">
                            <div class="sec-head"><h3>문장 조각</h3>${myPhrases.length ? '<button type="button" class="term-link" data-act="shareMyPhrases">내 문장 공유</button>' : ''}</div>
                            <div>${Object.entries(bank).map(([cat, list]) => `<details class="guide-more" data-cat="${escapeHTML(cat)}" ${bankOpen.has(cat) ? 'open' : ''} data-on-toggle="keepBankOpen(this.dataset.cat, this.open)"><summary>${escapeHTML(cat)} ${list.length}개</summary>${list.map((p, i) => `<div class="phrase-row"><button type="button" class="phrase" data-p="${escapeHTML(p)}" data-act="appendPhrase" data-arg-key="p">${escapeHTML(p)}</button>${cat === '내 문장' ? `<button type="button" class="icon-btn" data-on-click="removeMyPhrase(${i})" aria-label="내 문장 삭제"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>` : ''}</div>`).join('')}</details>`).join('')}</div>
                            <div class="record-mine"><label class="field" for="my-phrase-input">내 문장 넣기</label><div><input id="my-phrase-input" class="field-in" type="text" maxlength="200" placeholder="자주 쓰는 문장"><button type="button" class="ui-btn" data-act="addMyPhrase">저장</button></div><button type="button" class="term-link" data-act="promptImportSharedPhrases">동료 문장 가져오기</button></div>
                        </section>
                        <section class="sec record-check">
                            <h3>기재 점검</h3>
                            <div id="record-issues" class="space-y-2"></div>
                            <div id="record-preview" class="hidden"></div>
                            <p class="sec-note">기재요령의 대표 항목만 찾아요. 잡아내지 못하는 표현도 있으니 마지막 판단은 올해 기재요령을 따르세요.</p>
                        </section>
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
            const status = document.getElementById('record-save-status'); if (status) status.textContent = ''; // 저장한 때는 옆의 저장 표시에 나옴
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
            bEl.className = over ? 'is-over' : '';
            const bar = document.getElementById('record-bar'); bar.style.width = `${Math.min(100, Math.round(bytes / limit * 100))}%`; bar.className = over ? 'is-over' : '';
            document.querySelectorAll('.phrase').forEach(b => b.classList.toggle('is-used', text.includes(b.dataset.p)));
            const issues = checkRecord(text);
            const endCounts = {};
            (text.match(/[가-힣]{2,}(?:함|임|됨|보임|돋보임|있음|줌)\./g) || []).forEach(w => { endCounts[w] = (endCounts[w] || 0) + 1; });
            const repeatedEnds = Object.entries(endCounts).filter(([, c]) => c >= 3).map(([w, c]) => `${w}(${c}회)`);
            const canAutoFix = /[가-힣]다\.(?=\s|$)|[~!♡♥★☆^]|[\u{1F300}-\u{1FAFF}]| {2,}/u.test(text);
            const box = document.getElementById('record-issues'); const pv = document.getElementById('record-preview');
            if (!text.trim()) { box.innerHTML = '<p class="sec-note">글을 쓰면 점검 결과가 나와요.</p>'; pv.classList.add('hidden'); return; }
            if (!issues.length && !repeatedEnds.length) { box.innerHTML = '<p class="sec-note"><b>발견된 문제가 없어요.</b></p>'; pv.classList.add('hidden'); return; }
            const grouped = {}; issues.forEach(f => { const k = f.rule.msg; (grouped[k] = grouped[k] || { rule: f.rule, words: new Set() }).words.add(f.text.trim() || '(공백)'); });
            if (repeatedEnds.length) {
                grouped['__repeat__'] = { rule: { level: '주의', msg: '같은 서술어 맺음이 3회 이상 반복되었어요. 다양한 표현으로 바꾸어 보세요.' }, words: new Set(repeatedEnds) };
            }
            const fixBtnHTML = canAutoFix ? `<div class="pt-1"><button type="button" data-act="autoFixRecordText" class="ui-btn">한 번에 고치기</button> <span class="sec-note">연속 공백, 특수문자, '~다.' 어미를 정리해요.</span></div>` : '';
            box.innerHTML = Object.values(grouped).map(g => `<div class="flex items-start gap-2 text-sm"><span class="shrink-0 px-2 py-0.5 rounded-md font-bold ${g.rule.level === '금지' ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300' : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'}">${g.rule.level}</span><span class="text-slate-700 dark:text-slate-200">${escapeHTML(g.rule.msg)} <span class="text-slate-400">— ${escapeHTML([...g.words].slice(0, 5).join(', '))}</span></span></div>`).join('') + fixBtnHTML;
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
            if (el.value.includes(p)) { showToast('이미 넣은 문장이에요.', 'info'); return; }
            el.value = el.value.trim() ? `${el.value.replace(/\s+$/, '')} ${p}` : p;
            onRecordInput(); el.scrollTop = el.scrollHeight;
            if (window.matchMedia('(pointer: fine)').matches) el.focus({ preventScroll: true }); // 휴대폰은 자판이 열리거나 화면이 튀지 않게 그대로 둠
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
            const label = { empty: ['빈칸', 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'], over: ['바이트 초과', 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200'], ban: ['금지어', 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200'], warn: ['주의 표현', 'bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200'], ok: ['통과', 'bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200'] };
            const count = k => rows.reduce((n, r) => n + r.cells.filter(x => x.status === k).length, 0);
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">반 전체 생기부 마감 점검</h3>
                        <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">학생 ${rows.length}명 · 통과 ${count('ok')} · 주의 ${count('warn')} · 금지어 ${count('ban')} · 바이트 초과 ${count('over')} · 빈칸 ${count('empty')}</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    ${rows.length ? `<div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700"><table class="w-full text-xs min-w-[460px]">
                        <thead class="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"><tr><th class="p-2 text-left">학생</th>${RECORD_AREAS.map(a => `<th class="p-2 text-left">${a.short}</th>`).join('')}</tr></thead>
                        <tbody>${rows.map(r => `<tr class="border-t border-slate-100 dark:border-slate-700"><td class="p-2 font-bold text-slate-800 dark:text-slate-100">${escapeHTML(r.student)}</td>${r.cells.map(x => `<td class="p-1.5"><button type="button" data-st="${escapeHTML(r.student)}" data-area="${x.area}" data-on-click="openRecordDraft(this.dataset.st, this.dataset.area)" class="min-h-[40px] w-full text-left px-2 py-1 rounded-lg font-bold ${label[x.status][1]}" title="눌러서 이 칸 고치기">${label[x.status][0]}${x.status === 'over' ? ` ${x.bytes}/${x.limit}` : x.status === 'ban' ? ` ${x.ban}` : x.status === 'warn' ? ` ${x.warn}` : ''}</button></td>`).join('')}</tr>`).join('')}</tbody>
                    </table></div>` : '<p class="text-sm text-slate-600 dark:text-slate-300">학생 명단이 없어요. 학생 명단을 먼저 넣어 주세요.</p>'}
                    <p class="text-xs text-slate-500 dark:text-slate-400">칸을 누르면 그 학생의 그 영역으로 이동해요. 금지어·주의는 단순 패턴 점검이므로 최종 판단은 당해 연도 기재요령을 따르세요.</p>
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
            const students = getRecordStudents(), roster = classRoster();
            // 엑셀이 =,+,-,@로 시작하는 칸을 수식으로 실행하지 않도록 앞에 '를 붙임
            const csvCell = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
            const rows = [['번호', '학생명', '행동특성 및 종합의견', '행발 바이트', '교과 세부능력 및 특기사항', '세특 바이트', '창의적 체험활동 특기사항', '창체 바이트']];
            if (RECORD_AREAS.some(a => (drafts[a.id] || '').trim())) {
                const b = drafts.behavior || '', s = drafts.subject || '', ac = drafts.activity || '';
                rows.push(['-', '(공통 연습장)', b, neisBytes(b), s, neisBytes(s), ac, neisBytes(ac)]);
            }
            students.forEach(st => {
                const b = drafts[recordDraftKey('behavior', st)] || '';
                const s = drafts[recordDraftKey('subject', st)] || '';
                const ac = drafts[recordDraftKey('activity', st)] || '';
                rows.push([String(roster.find(x => x.name === st)?.no ?? ''), bareName(st), b, neisBytes(b), s, neisBytes(s), ac, neisBytes(ac)]);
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

        function getCounsel() { const l = Storage.get('counsel_records', []); return Array.isArray(l) ? withStudentNames(l) : []; }
        function withStudentNames(list) { const known = parseNameList(Storage.get('class_names', '')); return list.map(r => r && typeof r.student === 'string' ? { ...r, student: studentName(r.student, known) } : r); }
        function saveCounsel(list) { return Storage.set('counsel_records', list); }
        // ---------- 출결 증빙 체크 (학생별 결석 종류·기간 → 받아야 할 서류·마감, 받음 체크, 누락 목록) ----------
        function getAttendance() { const v = Storage.get('attendance_evidence', []); return Array.isArray(v) ? withStudentNames(v.filter(validAttendanceRecord)) : []; }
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
            const today = ymd(new Date());
            const fmt = s => { const d = parseYMD(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
            const row = r => {
                const left = Math.round((attendanceDue(r) - parseYMD(today)) / 86400000);
                return `<li class="rec${r.received ? ' is-done' : ''}" data-rec="${escapeHTML(r.id)}">
                    <label class="check"><input type="checkbox" ${r.received ? 'checked' : ''} data-id="${escapeHTML(r.id)}" data-on-change="toggleAttendanceReceived(this.dataset.id)" aria-label="${escapeHTML(r.student)} 서류 받음"><b>${escapeHTML(r.student)}</b></label>
                    <span class="rec-due${r.received ? '' : left < 0 ? ' is-late' : ''}">${r.received ? '받음' : left < 0 ? `${-left}일 지남` : left === 0 ? '오늘 마감' : `마감 ${left}일 전`}</span>
                    <button type="button" class="icon-btn" data-id="${escapeHTML(r.id)}" data-act="deleteAttendance" data-arg-key="id" aria-label="${escapeHTML(r.student)} 기록 삭제"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
                    <p>${escapeHTML(ATT_KINDS[r.kind].label)} · ${fmt(r.from)}${r.to !== r.from ? `~${fmt(r.to)}` : ''}<br><small>${escapeHTML(ATT_KINDS[r.kind].docs)}</small></p>
                </li>`;
            };
            const sorted = [...all].sort((a, b) => (a.received - b.received) || (attendanceDue(a) - attendanceDue(b)));
            container.innerHTML = `
                <div class="page animate-fade-in">
                    <div class="page-head"><div><h2>출결 증빙 체크</h2><p>결석 종류를 고르면 받을 서류와 마감을 알려 줘요. 받았으면 체크하세요.</p></div></div>
                    <details class="privacy-note">
                        <summary>${saveBadgeHTML(['attendance_evidence'])}<span>자세히</span></summary>
                        <div><p>학생 이름과 결석 기록은 서버로 보내지 않고 <b>이 기기에만</b> 저장돼요. ${Vault.state === 'unlocked' ? '<b>개인 기록 잠금</b>으로 암호화되어 있어요. ' : ''}서류 마감(결석 후 며칠 이내)은 일반적인 기준이며 <b>학교 학업성적관리규정</b>을 따르세요. 공식 출결 처리는 나이스에서 합니다.</p>${Vault.state === 'unlocked' ? '' : '<button type="button" class="term-link" data-nav="mybox" data-nav-param="vault">비밀번호로 잠그기</button>'}</div>
                    </details>
                    <section class="sec">
                        <h3>결석 기록 넣기</h3>
                        <div class="field-row is-four">
                            <label class="field">학생<input id="att-student" class="field-in" list="att-names" maxlength="30" autocomplete="off" placeholder="이름"></label>
                            <label class="field">종류<select id="att-kind" class="field-in" data-on-change="showAttendanceDocs(this.value)">${Object.entries(ATT_KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
                            <label class="field">시작일<input id="att-from" class="field-in" type="date" value="${today}"></label>
                            <label class="field">종료일<input id="att-to" class="field-in" type="date" value="${today}"></label>
                        </div>
                        <datalist id="att-names">${names.map(n => `<option value="${escapeHTML(n)}">`).join('')}</datalist>
                        <p class="sec-note"><b>받을 서류</b> <span id="att-docs">${escapeHTML(ATT_KINDS.sick.docs)}</span></p>
                        <button type="button" class="ui-btn-primary is-wide" data-act="addAttendance">기록 저장</button>
                    </section>
                    <section class="sec">
                        <div class="sec-head"><h3>기록 ${all.length}건 <small>서류 안 받음 <b${pending.length ? ' class="is-late"' : ''}>${pending.length}건</b>${late ? `, 마감 지남 ${late}건` : ''}</small></h3>
                            ${all.length ? '<div class="btn-row"><button type="button" class="ui-btn" data-act="copyAttendanceMissing">누락 목록 복사</button><button type="button" class="ui-btn" data-act="clearReceivedAttendance">받은 기록 지우기</button></div>' : ''}</div>
                        ${sorted.length ? `<ul class="recs">${sorted.map(row).join('')}</ul>` : '<p class="sec-note">아직 기록이 없어요. 결석한 학생이 생기면 위에서 넣으세요.</p>'}
                    </section>
                </div>
            ` + FOOTER_HTML;
        }
        function addAttendance() {
            const student = studentName(document.getElementById('att-student')?.value).slice(0, 30);
            const kind = document.getElementById('att-kind')?.value; let from = document.getElementById('att-from')?.value, to = document.getElementById('att-to')?.value;
            if (!student) { fieldError('att-student', '학생 이름을 넣어 주세요.'); return; }
            if (!validBackupDate(from)) { fieldError('att-from', '날짜를 골라 주세요.'); return; }
            if (!validBackupDate(to)) { fieldError('att-to', '날짜를 골라 주세요.'); return; }
            if (to < from) [from, to] = [to, from];
            const list = getAttendance();
            if (list.length >= 500) { showToast('기록이 500건으로 가득 찼어요. 받은 기록을 정리해 주세요.', 'error'); return; }
            const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
            list.push({ id, student, kind, from, to, received: false });
            if (Storage.set('attendance_evidence', list)) { showToast(`${student} 학생 기록을 저장했어요.`); router.render(); showNewRecord(id); }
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
            const sopt = counselScheduleOpts();
            const formOpen = !!editing || counselFormOpen || !list.length;
            container.innerHTML = `
                <div class="page animate-fade-in">
                    <div class="page-head"><div><h2>상담 기록장</h2><p>학부모·학생 상담을 기록하고, 상담주간 일정표를 만들어요.</p></div></div>
                    <details class="privacy-note">
                        <summary>${saveBadgeHTML(['counsel_records', 'counsel_schedule_opts'])}<span>자세히</span></summary>
                        <div><p>상담 기록은 서버로 보내지 않고 <b>이 기기의 이 브라우저에만</b> 저장돼요. ${Vault.state === 'unlocked' ? '<b>개인 기록 잠금</b>으로 암호화되어 있어요. ' : ''}공용 PC에서는 쓰지 마시고, 기기를 바꿀 때는 아래 '암호화 백업'으로 옮기세요. 민감한 내용은 학교 공식 상담 기록(나이스 등) 지침을 우선 따르세요.</p>${Vault.state === 'unlocked' ? '' : '<button type="button" class="term-link" data-nav="mybox" data-nav-param="vault">비밀번호로 잠그기</button>'}</div>
                    </details>
                    <div class="counsel-grid">
                        ${formOpen ? '' : '<button type="button" class="ui-btn-primary counsel-new" data-act="openCounselForm">새 상담 기록 쓰기</button>'}
                        <section class="sec counsel-form${formOpen ? ' is-open' : ''}">
                            <h3 id="cs-form-title" tabindex="-1">${editing ? '상담 기록 고치기' : '새 상담 기록'}</h3>
                            <div class="field-row">
                                <label class="field">학생<input id="cs-student" class="field-in" type="text" list="cs-students" autocomplete="off" value="${escapeHTML(r.student)}" placeholder="이름"></label>
                                <label class="field">날짜<input id="cs-date" class="field-in" type="date" value="${escapeHTML(r.date)}"></label>
                                <label class="field">상담 대상<select id="cs-who" class="field-in">${COUNSEL_WHO.map(w => `<option ${w === r.who ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
                                <label class="field">방법<select id="cs-how" class="field-in">${COUNSEL_HOW.map(w => `<option ${w === r.how ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
                            </div>
                            <datalist id="cs-students">${students.map(n => `<option value="${escapeHTML(n)}">`).join('')}</datalist>
                            <label class="field">주제<input id="cs-topic" class="field-in" type="text" maxlength="60" value="${escapeHTML(r.topic)}" placeholder="예: 교우관계, 학습 습관"></label>
                            <label class="field">상담 내용<textarea id="cs-summary" class="field-in" rows="5" placeholder="주요 내용을 간단히 적어 주세요">${escapeHTML(r.summary)}</textarea></label>
                            <label class="field">다음에 할 일 <small>(선택)</small><input id="cs-followup" class="field-in" type="text" maxlength="120" value="${escapeHTML(r.followup)}" placeholder="예: 2주 뒤 전화로 확인"></label>
                            <div class="btn-row"><button type="button" class="ui-btn-primary is-wide" data-act="saveCounselRecord">${editing ? '고친 내용 저장' : '기록 저장'}</button>${editing || (list.length && counselFormOpen) ? '<button type="button" class="ui-btn counsel-cancel" data-act="closeCounselForm">취소</button>' : ''}</div>
                        </section>
                        <section class="sec counsel-list">
                            <div class="sec-head"><h3>상담 기록 <small id="counsel-count"></small></h3></div>
                            ${list.length ? `<div class="counsel-filter"><select class="field-in" data-on-change="setCounselFilter('student', this.value)" aria-label="학생 고르기"><option value="">전체 학생</option>${students.map(n => `<option value="${escapeHTML(n)}" ${counselFilter.student === n ? 'selected' : ''}>${escapeHTML(n)}</option>`).join('')}</select>
                                <input type="search" class="field-in" value="${escapeHTML(counselFilter.q)}" data-on-input="setCounselFilter('q', this.value)" placeholder="내용 찾기" aria-label="상담 내용 찾기">
                                <label class="check"><input type="checkbox" ${counselFilter.pending ? 'checked' : ''} data-on-change="setCounselFilter('pending', this.checked)"> 할 일이 남은 것만</label></div>` : ''}
                            <div id="counsel-list"></div>
                        </section>
                    </div>

                    <div class="folds">
                        <details class="guide-more" ${counselSchedule ? 'open' : ''}><summary>상담주간 일정표 만들기</summary>
                            <div class="fold-body">
                                <div class="field-row is-five">
                                    <label class="field">시작일<input id="sc-from" class="field-in" type="date" value="${sopt.from}"></label>
                                    <label class="field">종료일<input id="sc-to" class="field-in" type="date" value="${sopt.to}"></label>
                                    <label class="field">시작 시각<input id="sc-start" class="field-in" type="time" value="${sopt.start}"></label>
                                    <label class="field">종료 시각<input id="sc-end" class="field-in" type="time" value="${sopt.end}"></label>
                                    <label class="field">한 명에<select id="sc-slot" class="field-in">${[10,15,20,25,30].map(n => `<option value="${n}" ${sopt.slot === n ? 'selected' : ''}>${n}분</option>`).join('')}</select></label>
                                </div>
                                <label class="field">상담 신청 학생 <small>(적은 순서대로 배정, 비우면 명단 전체)</small><textarea id="sc-names" class="field-in" rows="2" placeholder="예: 김학생, 이학생">${escapeHTML(sopt.names)}</textarea></label>
                                <div class="btn-row"><button type="button" class="ui-btn-primary" data-act="makeCounselSchedule">일정표 만들기</button><span class="sec-note">주말은 자동으로 빠져요.</span></div>
                                <div id="counsel-schedule"></div>
                            </div>
                        </details>
                        <details class="guide-more"><summary>상담 기록 암호화 백업</summary>
                            <div class="fold-body">
                                <p class="sec-note">비밀번호로 잠근 파일(AES-256)로 저장해요. <b>비밀번호를 잊으면 누구도 되살릴 수 없어요.</b></p>
                                <label class="field">백업 비밀번호<input id="cs-pw" class="field-in" type="password" autocomplete="new-password" placeholder="8자 이상"></label>
                                <div class="btn-row"><button type="button" class="ui-btn" data-act="exportCounselEncrypted">암호화 백업 받기</button><label class="ui-btn">백업 불러오기<input type="file" accept=".json,application/json" data-on-change="importCounselEncrypted(event)" class="sr-only"></label></div>
                            </div>
                        </details>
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
            const count = document.getElementById('counsel-count'); if (count) count.textContent = `${list.length}건`;
            if (!list.length) { box.innerHTML = `<p class="sec-note">${getCounsel().length ? '조건에 맞는 기록이 없어요.' : '아직 상담 기록이 없어요. 첫 기록을 남겨 보세요.'}</p>`; return; }
            box.innerHTML = `<div class="recs">${list.map(r => `
                <article class="rec" data-rec="${escapeHTML(r.id)}">
                    <h4>${escapeHTML(r.student || '(이름 없음)')}</h4>
                    <div class="rec-acts"><button type="button" class="icon-btn" data-on-click="editCounselRecord('${r.id}')" aria-label="고치기"><i class="fa-solid fa-pen" aria-hidden="true"></i></button><button type="button" class="icon-btn" data-on-click="deleteCounselRecord('${r.id}')" aria-label="삭제"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></div>
                    <p><small>${escapeHTML(koreanDate(parseYMD(r.date)))} · ${escapeHTML(r.who)} · ${escapeHTML(r.how)}</small></p>
                    ${r.topic ? `<p><b>${escapeHTML(r.topic)}</b></p>` : ''}${r.summary ? `<p class="whitespace-pre-wrap">${escapeHTML(r.summary)}</p>` : ''}
                    ${r.followup ? `<label class="check${r.done ? ' is-done' : ''}"><input type="checkbox" ${r.done ? 'checked' : ''} data-on-change="toggleCounselDone('${r.id}')"><span>할 일: ${escapeHTML(r.followup)}</span></label>` : ''}
                </article>`).join('')}</div>`;
        }
        function saveCounselRecord() {
            const v = id => document.getElementById(id).value;
            const rawDate = v('cs-date');
            const rec = { date: rawDate && !isNaN(parseYMD(rawDate)) ? rawDate : ymd(new Date()), student: studentName(v('cs-student')), who: v('cs-who'), how: v('cs-how'), topic: v('cs-topic').trim(), summary: v('cs-summary').trim(), followup: v('cs-followup').trim() };
            if (!rec.student) { fieldError('cs-student', '학생 이름을 넣어 주세요.'); return; }
            if (!rec.summary && !rec.topic) { fieldError('cs-summary', '주제나 상담 내용을 적어 주세요.'); return; }
            const list = getCounsel();
            if (counselEditId) { const i = list.findIndex(r => r.id === counselEditId); if (i >= 0) list[i] = { ...list[i], ...rec }; }
            const id = counselEditId || 'cs_' + Date.now() + Math.random().toString(36).slice(2, 6);
            if (!counselEditId) list.push({ id, done: false, ...rec });
            if (!saveCounsel(list)) return;
            showToast(counselEditId ? '상담 기록을 고쳤어요.' : '상담 기록을 저장했어요.'); counselEditId = null; counselFormOpen = false;
            Object.assign(counselFilter, { student: '', q: '', pending: false }); router.render(); showNewRecord(id); // 거르기를 풀어 방금 저장한 기록이 꼭 보이게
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
            if (isNaN(from) || isNaN(to) || !(to >= from) || !/^\d{2}:\d{2}$/.test(o.start) || !/^\d{2}:\d{2}$/.test(o.end) || !(e > s)) { fieldError(!(to >= from) ? 'sc-to' : 'sc-end', '시작보다 뒤로 골라 주세요.'); return; }
            Storage.set('counsel_schedule_opts', o);
            const names = parseNameList(o.names).length ? parseNameList(o.names) : parseNameList(Storage.get('class_names', ''));
            if (!names.length) { fieldError('sc-names', '상담할 학생 이름을 적어 주세요.'); return; }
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
                    <table class="w-full text-sm"><thead class="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"><tr><th class="p-2 text-left">날짜</th><th class="p-2 text-left">시간</th><th class="p-2 text-left">학생</th></tr></thead>
                    <tbody>${rows.map(r => `<tr class="border-t border-slate-100 dark:border-slate-700 text-slate-700 dark:text-slate-200"><td class="p-2">${escapeHTML(koreanDate(parseYMD(r.date)))}</td><td class="p-2 tabular-nums">${r.time}</td><td class="p-2 font-semibold">${escapeHTML(r.name)}</td></tr>`).join('')}</tbody></table>
                </div>
                <p class="${left.length ? 'field-error' : 'sec-note'}">${left.length ? `배정 못 한 학생: ${escapeHTML(left.join(', '))}` : `모두 배정했어요${free ? ` (빈 시간 ${free}칸)` : ''}.`}</p>
                <div class="btn-row"><button type="button" class="ui-btn" data-act="copyCounselSchedule">알림장용 복사</button><button type="button" class="ui-btn" data-act="printCounselSchedule">인쇄</button></div>`;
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
