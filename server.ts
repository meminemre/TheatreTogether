import express from 'express';
import http from 'http';
import { Server, type Socket } from 'socket.io';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDevCommand = process.env.npm_lifecycle_event === 'dev';
const hasBuiltDist = fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
const isProd = !isDevCommand && (process.env.NODE_ENV === 'production' || hasBuiltDist);
const PORT = Number(process.env.PORT) || 3000;

function sanitizeAvatarConfig(raw: any, fallbackColor: string) {
  if (!raw || typeof raw !== 'object') {
    return {
      characterType: 'custom',
      gender: 'male',
      presetId: undefined,
      archetype: 'street_hoodie',
      outfitStyle: '#f4f4f6',
      skinTone: '#fcd34d',
      skinColor: '#fcd34d',
      outfitColor: fallbackColor,
      accentColor: '#f4f4f6',
      hairStyle: 'textured_quiff',
      hairColor: '#1e293b',
      headwear: 'none',
      eyewear: 'retro_3d_glasses',
      backBling: 'none',
      expression: 'retro_3d_glasses'
    };
  }
  return {
    characterType: raw.characterType === 'preset' ? 'preset' : 'custom',
    gender: raw.gender === 'female' ? 'female' : 'male',
    presetId: raw.presetId ? String(raw.presetId).slice(0, 24) : undefined,
    archetype: String(raw.archetype || 'street_hoodie').slice(0, 24),
    outfitStyle: String(raw.outfitStyle || raw.accentColor || '#f4f4f6').slice(0, 24),
    skinTone: String(raw.skinTone || raw.skinColor || '#fcd34d').slice(0, 12),
    skinColor: String(raw.skinColor || raw.skinTone || '#fcd34d').slice(0, 12),
    outfitColor: String(raw.outfitColor || fallbackColor).slice(0, 12),
    accentColor: String(raw.accentColor || raw.outfitStyle || '#f4f4f6').slice(0, 12),
    hairStyle: String(raw.hairStyle || 'textured_quiff').slice(0, 24),
    hairColor: String(raw.hairColor || '#1e293b').slice(0, 12),
    headwear: String(raw.headwear || 'none').slice(0, 24),
    eyewear: String(raw.eyewear || raw.expression || 'none').slice(0, 24),
    backBling: String(raw.backBling || 'none').slice(0, 24),
    expression: String(raw.expression || raw.eyewear || 'happy').slice(0, 24)
  };
}

type UserRole = 'admin' | 'moderator' | 'user';
type AuthAccessMode = 'open_access' | 'strict_whitelist';
type QueueControlMode = 'public' | 'staff_only';
type CinemaLightingMode = 'auto' | 'cinema_dim' | 'concert_mode' | 'maintenance';

interface ServerSettings {
  authMode: AuthAccessMode;
  queueControlMode: QueueControlMode;
  whitelistedIdentifiers: string[];
  lightingMode?: CinemaLightingMode;
}

interface UserAccountRecord {
  uid: string;
  username: string;
  email: string;
  password: string;
  role: UserRole;
  color: string;
  createdAt: number;
}

interface PlayerState {
  id: string;
  uid: string;
  username: string;
  color: string;
  role: UserRole;
  universityDomain: string;
  isMutedChat: boolean;
  isMutedVoice: boolean;
  isSelfMuted?: boolean;
  isBanned: boolean;
  avatarConfig?: any;
  position: [number, number, number];
  rotation: number;
  isWalking?: boolean;
  isSitting: boolean;
  isBed?: boolean;
  seatId?: string;
  activeEmote?: string | null;
  zone: 'Lobby' | 'Corridor' | 'Theater';
  lastActionTime: number;
}

interface ScheduledBreakState {
  id: string;
  mode: 'video_timestamp' | 'clock_time' | 'immediate';
  targetVideoSeconds?: number;
  targetClockTime?: string; // "HH:MM"
  durationMinutes: number;
  reason: string;
  scheduledBy: string;
  isActive: boolean;
  breakStartedAt?: number;
  breakEndsAt?: number;
}

interface CinemaState {
  videoId: string;
  title: string;
  url: string;
  duration: number;
  playing: boolean;
  isPaused: boolean;
  currentTime: number;
  pausedAtElapsed: number;
  startedAt: number;
  serverTime?: number;
  requestedBy: string;
  requestedByColor: string;
  scheduledBreak?: ScheduledBreakState | null;
}

interface ChatMessage {
  id: string;
  senderId: string;
  username: string;
  color: string;
  role?: UserRole;
  text: string;
  timestamp: number;
}

interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  url: string;
  duration?: number;
  addedBy: string;
  addedByColor: string;
}

interface AuditLogItem {
  id: string;
  actorUid: string;
  actorUsername: string;
  actorRole: UserRole;
  actionType:
    | 'join'
    | 'leave'
    | 'mute_chat'
    | 'mute_voice'
    | 'kick_ban'
    | 'role_change'
    | 'media_control'
    | 'scheduled_break'
    | 'settings_change'
    | 'lighting_change'
    | 'ban'
    | 'unban'
    | 'password_change';
  targetUsername: string;
  details: string;
  timestamp: number;
}

interface RegisteredUserRecord {
  uid: string;
  username: string;
  emailDomain: string;
  role: UserRole;
  color: string;
  isMutedChat: boolean;
  isMutedVoice: boolean;
  isBanned: boolean;
  ip?: string;
  lastSeenAt: number;
}

interface BannedRecord {
  id: string;
  uid?: string;
  ip?: string;
  username: string;
  reason: string;
  bannedBy: string;
  bannedByUid: string;
  bannedAt: number;
}

const KNOWN_DURATIONS: Record<string, number> = {
  'aqz-KE-bpKQ': 635,
  'qIcTM8WXFjk': 254,
  'cWGEvYd8y_c': 602,
  'eRsGyueVLvQ': 888,
  '93tK31YpZfU': 461
};

const BOOTSTRAPPED_ADMIN_EMAIL = 'mehmeteminemre19@gmail.com';

async function startServer() {
  const app = express();
  app.use(express.json());
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  const players = new Map<string, PlayerState>();
  const registeredUsers = new Map<string, RegisteredUserRecord>();
  const userAccounts = new Map<string, UserAccountRecord>(); // key: lowercase username
  const auditLogs: AuditLogItem[] = [];

  // Global Server Configuration (Auth Mode, Queue Control Mode & Cinema Lighting)
  let serverSettings: ServerSettings = {
    authMode: 'open_access',
    queueControlMode: 'public',
    whitelistedIdentifiers: ['admin', BOOTSTRAPPED_ADMIN_EMAIL],
    lightingMode: 'auto'
  };

  // Persistent storage for admin credentials and bans
  const DATA_DIR = path.resolve(__dirname, '.data');
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch {}
  }
  const ADMIN_CREDS_FILE = path.resolve(DATA_DIR, 'admin_credentials.json');
  const BANS_FILE = path.resolve(DATA_DIR, 'bans.json');

  let currentAdminPassword = 'admin';
  try {
    if (fs.existsSync(ADMIN_CREDS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_CREDS_FILE, 'utf-8'));
      if (parsed?.password) {
        currentAdminPassword = String(parsed.password);
      }
    }
  } catch {}

  function saveAdminPassword(newPass: string) {
    currentAdminPassword = newPass;
    const adminAcc = userAccounts.get('admin');
    if (adminAcc) adminAcc.password = newPass;
    try {
      fs.writeFileSync(
        ADMIN_CREDS_FILE,
        JSON.stringify({ username: 'admin', password: newPass, updatedAt: Date.now() }, null, 2)
      );
    } catch {}
  }

  const bannedRecords = new Map<string, BannedRecord>(); // key: id
  const bannedIPs = new Set<string>();
  const bannedUIDs = new Set<string>();

  function loadBans() {
    try {
      if (fs.existsSync(BANS_FILE)) {
        const list: BannedRecord[] = JSON.parse(fs.readFileSync(BANS_FILE, 'utf-8'));
        if (Array.isArray(list)) {
          list.forEach((item) => {
            bannedRecords.set(item.id, item);
            if (item.ip) bannedIPs.add(item.ip.trim());
            if (item.uid) bannedUIDs.add(item.uid.trim());
          });
        }
      }
    } catch {}
  }
  loadBans();

  function saveBans() {
    try {
      const list = Array.from(bannedRecords.values());
      fs.writeFileSync(BANS_FILE, JSON.stringify(list, null, 2));
    } catch {}
  }

  function getClientIp(socket: Socket): string {
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    const raw = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : socket.handshake.address || '';
    return raw.replace(/^::ffff:/, '').trim() || '127.0.0.1';
  }

  // ===========================================================================
  // SEED DEFAULT ADMIN ACCOUNT ON STARTUP (Username: admin / Password: admin)
  // ===========================================================================
  const defaultAdminUid = 'user_admin';
  userAccounts.set('admin', {
    uid: defaultAdminUid,
    username: 'admin',
    email: 'admin@theatretogether.app',
    password: currentAdminPassword,
    role: 'admin',
    color: '#ef4444',
    createdAt: Date.now()
  });

  registeredUsers.set(defaultAdminUid, {
    uid: defaultAdminUid,
    username: 'admin',
    emailDomain: 'theatretogether.app',
    role: 'admin',
    color: '#ef4444',
    isMutedChat: false,
    isMutedVoice: false,
    isBanned: false,
    lastSeenAt: Date.now()
  });

  function findAccountByIdentifier(identifier: string): UserAccountRecord | undefined {
    const clean = identifier.trim().toLowerCase();
    if (!clean) return undefined;
    if (userAccounts.has(clean)) {
      return userAccounts.get(clean);
    }
    for (const acc of userAccounts.values()) {
      if (acc.email.toLowerCase() === clean || acc.uid.toLowerCase() === clean) {
        return acc;
      }
    }
    return undefined;
  }

  function extractDomain(emailOrIdentifier: string): string {
    const clean = (emailOrIdentifier || '').trim().toLowerCase();
    if (clean.includes('@')) {
      const parts = clean.split('@');
      return parts[1]?.slice(0, 64) || 'theatretogether.app';
    }
    return 'theatretogether.app';
  }

  function addAuditLog(entry: Omit<AuditLogItem, 'id' | 'timestamp'>) {
    const item: AuditLogItem = {
      ...entry,
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now()
    };
    auditLogs.unshift(item);
    if (auditLogs.length > 250) {
      auditLogs.pop();
    }
    broadcastAdminSync();
  }

  function broadcastAdminSync() {
    const activePlayers = Array.from(players.values());
    const allRegistered = Array.from(registeredUsers.values()).sort(
      (a, b) => b.lastSeenAt - a.lastSeenAt
    );
    const allBans = Array.from(bannedRecords.values()).sort((a, b) => b.bannedAt - a.bannedAt);

    players.forEach((p, sockId) => {
      if (p.role === 'admin') {
        io.to(sockId).emit('admin:sync_data', {
          registeredUsers: allRegistered,
          auditLogs: auditLogs.slice(0, 120),
          activePlayers,
          serverSettings,
          bannedRecords: allBans
        });
      } else if (p.role === 'moderator') {
        io.to(sockId).emit('admin:sync_data', {
          registeredUsers: allRegistered,
          auditLogs: [],
          activePlayers,
          serverSettings,
          bannedRecords: allBans
        });
      }
    });
  }

  // ===========================================================================
  // REST API ENDPOINTS FOR AUTHENTICATION, PASSWORD CHANGE & SERVER SETTINGS
  // ===========================================================================

  app.get('/api/server-config', (_req, res) => {
    res.json({
      serverSettings
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, desiredUsername, color } = req.body || {};
    const rawId = String(identifier || desiredUsername || '').trim();
    const rawPass = String(password ?? '');

    if (rawId.length < 2) {
      res.status(400).json({
        error: 'Please enter a valid username or email address (at least 2 characters).'
      });
      return;
    }

    const cleanKey = rawId.toLowerCase();
    const existingAcc = findAccountByIdentifier(cleanKey);

    // 1. Existing Account Login (e.g. default 'admin' / 'admin' or returning user)
    if (existingAcc) {
      // If account has a non-empty password, verify it
      if (existingAcc.password && existingAcc.password !== rawPass) {
        res.status(401).json({
          error:
            existingAcc.username === 'admin'
              ? 'Invalid password for admin account. (Default is admin / admin unless changed).'
              : 'Incorrect password for this username/email.'
        });
        return;
      }

      const reg = registeredUsers.get(existingAcc.uid);
      if (reg?.isBanned) {
        res.status(403).json({
          error: 'This account has been banned from the cinema server.'
        });
        return;
      }

      const displayUsername =
        desiredUsername && String(desiredUsername).trim().length >= 2 && existingAcc.username !== 'admin'
          ? String(desiredUsername).trim().slice(0, 24)
          : existingAcc.username;

      res.json({
        uid: existingAcc.uid,
        username: displayUsername,
        email: existingAcc.email,
        role: reg?.role || existingAcc.role,
        universityDomain: extractDomain(existingAcc.email)
      });
      return;
    }

    // 2. New User Registration / Login Check against Server Auth Mode
    if (serverSettings.authMode === 'strict_whitelist') {
      const isWhitelisted = serverSettings.whitelistedIdentifiers.some(
        (w) => w.trim().toLowerCase() === cleanKey
      );
      if (!isWhitelisted && cleanKey !== BOOTSTRAPPED_ADMIN_EMAIL) {
        res.status(403).json({
          error:
            'Server is currently in Strict Admin-Only / Whitelist Login mode. Please sign in as admin or ask an administrator to whitelist your username/email.'
        });
        return;
      }
    }

    // Create new account in Open Access (or Whitelisted) mode
    const isBootstrapAdmin = cleanKey === BOOTSTRAPPED_ADMIN_EMAIL;
    const assignedRole: UserRole = isBootstrapAdmin ? 'admin' : 'user';
    const cleanUsername = (
      desiredUsername && String(desiredUsername).trim().length >= 2
        ? String(desiredUsername).trim()
        : rawId.includes('@')
        ? rawId.split('@')[0]
        : rawId
    ).slice(0, 24);
    const emailStr = rawId.includes('@') ? rawId : `${cleanUsername.toLowerCase()}@theatretogether.app`;
    const newUid = `user_${cleanUsername.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const newAcc: UserAccountRecord = {
      uid: newUid,
      username: cleanUsername,
      email: emailStr,
      password: rawPass || 'player',
      role: assignedRole,
      color: color || '#3b82f6',
      createdAt: Date.now()
    };

    userAccounts.set(cleanUsername.toLowerCase(), newAcc);
    if (rawId.includes('@')) {
      userAccounts.set(cleanKey, newAcc);
    }

    registeredUsers.set(newUid, {
      uid: newUid,
      username: cleanUsername,
      emailDomain: extractDomain(emailStr),
      role: assignedRole,
      color: color || '#3b82f6',
      isMutedChat: false,
      isMutedVoice: false,
      isBanned: false,
      lastSeenAt: Date.now()
    });

    res.json({
      uid: newUid,
      username: cleanUsername,
      email: emailStr,
      role: assignedRole,
      universityDomain: extractDomain(emailStr)
    });
  });

  app.post('/api/auth/change-password', (req, res) => {
    const { uid, username, currentPassword, newPassword } = req.body || {};
    const cleanNew = String(newPassword || '').trim();
    if (cleanNew.length < 3) {
      res.status(400).json({
        error: 'New password must be at least 3 characters long.'
      });
      return;
    }

    let account =
      (uid && findAccountByIdentifier(String(uid))) ||
      (username && findAccountByIdentifier(String(username)));

    if (!account && username) {
      // Create an account record on the fly if the user joined via quick guest/Google session
      const cleanName = String(username).trim().slice(0, 24);
      account = {
        uid: String(uid || `user_${cleanName.toLowerCase()}`),
        username: cleanName,
        email: `${cleanName.toLowerCase()}@theatretogether.app`,
        password: cleanNew,
        role: 'user',
        color: '#3b82f6',
        createdAt: Date.now()
      };
      userAccounts.set(cleanName.toLowerCase(), account);
    } else if (account) {
      if (
        account.password &&
        currentPassword !== undefined &&
        currentPassword !== '' &&
        account.password !== String(currentPassword)
      ) {
        res.status(401).json({
          error: 'Current password does not match.'
        });
        return;
      }
      account.password = cleanNew;
      if (account.username === 'admin' || account.uid === defaultAdminUid) {
        saveAdminPassword(cleanNew);
      }
    }

    if (account) {
      addAuditLog({
        actorUid: account.uid,
        actorUsername: account.username,
        actorRole: account.role,
        actionType: 'password_change',
        targetUsername: account.username,
        details: `Updated account password`
      });
    }

    res.json({
      success: true,
      message: 'Password updated successfully!'
    });
  });

  // Dedicated /admin Login Endpoint
  app.post('/api/admin/login', (req, res) => {
    const { username, password } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase();
    const cleanPass = String(password ?? '');

    if (cleanUser !== 'admin') {
      res.status(401).json({ error: 'Geçersiz admin kullanıcı adı.' });
      return;
    }

    if (cleanPass !== currentAdminPassword) {
      res.status(401).json({ error: 'Hatalı admin şifresi! (Değiştirilmediyse varsayılan: admin)' });
      return;
    }

    res.json({
      success: true,
      uid: defaultAdminUid,
      username: 'admin',
      role: 'admin',
      email: 'admin@theatretogether.app',
      token: `admin_${Date.now()}`
    });
  });

  // Dedicated /admin Change Password Endpoint
  app.post('/api/admin/change-password', (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const cleanNew = String(newPassword || '').trim();

    if (cleanNew.length < 3) {
      res.status(400).json({ error: 'Yeni şifre en az 3 karakter olmalıdır.' });
      return;
    }

    if (currentPassword !== undefined && String(currentPassword) !== currentAdminPassword) {
      res.status(401).json({ error: 'Mevcut şifre hatalı!' });
      return;
    }

    saveAdminPassword(cleanNew);

    addAuditLog({
      actorUid: defaultAdminUid,
      actorUsername: 'admin',
      actorRole: 'admin',
      actionType: 'password_change',
      targetUsername: 'admin',
      details: 'Admin şifresi başarıyla değiştirildi'
    });

    res.json({ success: true, message: 'Admin şifresi başarıyla değiştirildi!' });
  });

  // BanManager REST Endpoints
  app.get('/api/admin/bans', (_req, res) => {
    res.json({
      bans: Array.from(bannedRecords.values()).sort((a, b) => b.bannedAt - a.bannedAt)
    });
  });

  app.post('/api/admin/ban', (req, res) => {
    const { uid, ip, username, reason, actorUsername } = req.body || {};
    const cleanUid = String(uid || '').trim();
    const cleanIp = String(ip || '').trim();
    const cleanName = String(username || cleanUid || cleanIp || 'Banned User').trim().slice(0, 32);
    const cleanReason = String(reason || 'Admin tarafından yasaklandı').trim().slice(0, 160);

    if (!cleanUid && !cleanIp) {
      res.status(400).json({ error: 'Yasaklamak için en az bir UID veya IP adresi girilmelidir.' });
      return;
    }

    if (cleanUid === defaultAdminUid || cleanName.toLowerCase() === 'admin') {
      res.status(400).json({ error: 'Admin hesabı yasaklanamaz.' });
      return;
    }

    const banId = `ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const banRecord: BannedRecord = {
      id: banId,
      uid: cleanUid || undefined,
      ip: cleanIp || undefined,
      username: cleanName,
      reason: cleanReason,
      bannedBy: actorUsername || 'admin',
      bannedByUid: defaultAdminUid,
      bannedAt: Date.now()
    };

    bannedRecords.set(banId, banRecord);
    if (cleanIp) bannedIPs.add(cleanIp);
    if (cleanUid) {
      bannedUIDs.add(cleanUid);
      const reg = registeredUsers.get(cleanUid);
      if (reg) reg.isBanned = true;
    }
    saveBans();

    // Kick matching connected players
    players.forEach((p, sockId) => {
      const pSock = io.sockets.sockets.get(sockId);
      const pIp = pSock ? getClientIp(pSock) : '';
      if ((cleanUid && p.uid === cleanUid) || (cleanIp && pIp === cleanIp)) {
        pSock?.emit('mod:kicked', { reason: cleanReason });
        players.delete(sockId);
        io.emit('player:left', { id: sockId });
        pSock?.disconnect(true);
      }
    });

    io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
    broadcastAdminSync();

    addAuditLog({
      actorUid: defaultAdminUid,
      actorUsername: actorUsername || 'admin',
      actorRole: 'admin',
      actionType: 'ban',
      targetUsername: cleanName,
      details: `Yasaklandı: ${cleanName} (UID: ${cleanUid || 'Yok'}, IP: ${cleanIp || 'Yok'}) - Sebep: ${cleanReason}`
    });

    res.json({ success: true, ban: banRecord });
  });

  app.post('/api/admin/unban', (req, res) => {
    const { banId, uid, ip, actorUsername } = req.body || {};
    let targetBan: BannedRecord | undefined;

    if (banId && bannedRecords.has(String(banId))) {
      targetBan = bannedRecords.get(String(banId));
    } else {
      for (const b of bannedRecords.values()) {
        if ((uid && b.uid === String(uid).trim()) || (ip && b.ip === String(ip).trim())) {
          targetBan = b;
          break;
        }
      }
    }

    if (targetBan) {
      bannedRecords.delete(targetBan.id);
      if (targetBan.ip) bannedIPs.delete(targetBan.ip);
      if (targetBan.uid) {
        bannedUIDs.delete(targetBan.uid);
        const reg = registeredUsers.get(targetBan.uid);
        if (reg) reg.isBanned = false;
      }
    }
    if (uid) {
      bannedUIDs.delete(String(uid).trim());
      const reg = registeredUsers.get(String(uid).trim());
      if (reg) reg.isBanned = false;
    }
    if (ip) {
      bannedIPs.delete(String(ip).trim());
    }
    saveBans();

    io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
    broadcastAdminSync();

    addAuditLog({
      actorUid: defaultAdminUid,
      actorUsername: actorUsername || 'admin',
      actorRole: 'admin',
      actionType: 'unban',
      targetUsername: targetBan?.username || String(uid || ip || 'User'),
      details: `Yasak kaldırıldı (UID: ${uid || targetBan?.uid || 'Yok'}, IP: ${ip || targetBan?.ip || 'Yok'})`
    });

    res.json({ success: true, message: 'Yasak başarıyla kaldırıldı.' });
  });

  // Default initial video: Sintel (matches CinemaScreen & Control Menu 100%)
  let cinemaState: CinemaState = {
    videoId: 'eRsGyueVLvQ',
    title: 'Sintel - Third Open Movie by Blender Foundation',
    url: 'https://www.youtube.com/watch?v=eRsGyueVLvQ',
    duration: 888,
    playing: true,
    isPaused: false,
    currentTime: 0,
    pausedAtElapsed: 0,
    startedAt: Date.now(),
    requestedBy: 'Cinema Projectionist',
    requestedByColor: '#ef4444',
    scheduledBreak: null
  };

  const videoQueue: QueueItem[] = [
    {
      id: 'q-default-1',
      videoId: 'aqz-KE-bpKQ',
      title: 'Big Buck Bunny (4K 60fps Blender Open Movie)',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      duration: 635,
      addedBy: 'Cinema Bot',
      addedByColor: '#ec4899'
    },
    {
      id: 'q-default-2',
      videoId: 'cWGEvYd8y_c',
      title: '1980s Retro Drive-In Movie Theater Intro & Countdowns',
      url: 'https://www.youtube.com/watch?v=cWGEvYd8y_c',
      duration: 602,
      addedBy: 'Cinema Bot',
      addedByColor: '#8b5cf6'
    }
  ];

  const chatMessages: ChatMessage[] = [];

  function getCalculatedCinemaTime(): number {
    if (cinemaState.isPaused || !cinemaState.playing) {
      return cinemaState.pausedAtElapsed;
    }
    return Math.max(0, (Date.now() - cinemaState.startedAt) / 1000);
  }

  function getSyncedCinemaState(): CinemaState {
    return {
      ...cinemaState,
      currentTime: getCalculatedCinemaTime(),
      serverTime: Date.now()
    };
  }

  function pauseCinemaVideoForBreak() {
    const elapsed = getCalculatedCinemaTime();
    cinemaState.playing = false;
    cinemaState.isPaused = true;
    cinemaState.pausedAtElapsed = elapsed;
    cinemaState.currentTime = elapsed;
  }

  function resumeCinemaVideoAfterBreak() {
    const elapsed = cinemaState.pausedAtElapsed || cinemaState.currentTime || 0;
    cinemaState.playing = true;
    cinemaState.isPaused = false;
    cinemaState.startedAt = Date.now() - elapsed * 1000;
  }

  let lastAdvanceAt = 0;

  function advanceToNextVideo(forceSkip: boolean = false): void {
    const now = Date.now();
    if (!forceSkip && now - lastAdvanceAt < 4000) {
      return;
    }
    lastAdvanceAt = now;

    if (videoQueue.length > 0) {
      const nextVideo = videoQueue.shift()!;
      const dur = nextVideo.duration || KNOWN_DURATIONS[nextVideo.videoId] || 0;
      cinemaState = {
        videoId: nextVideo.videoId,
        title: nextVideo.title,
        url: nextVideo.url,
        duration: dur,
        playing: true,
        isPaused: false,
        currentTime: 0,
        pausedAtElapsed: 0,
        startedAt: now,
        serverTime: now,
        requestedBy: nextVideo.addedBy,
        requestedByColor: nextVideo.addedByColor,
        scheduledBreak: cinemaState.scheduledBreak
      };
      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });
      io.emit('queue:updated', videoQueue);
    } else if (cinemaState.duration > 0 || forceSkip) {
      cinemaState.startedAt = now;
      cinemaState.currentTime = 0;
      cinemaState.pausedAtElapsed = 0;
      cinemaState.isPaused = false;
      cinemaState.playing = true;
      cinemaState.serverTime = now;
      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });
    }
  }

  // Server-side queue progression & Scheduled Break trigger loop
  setInterval(() => {
    const now = Date.now();
    const sb = cinemaState.scheduledBreak;

    if (sb) {
      if (sb.isActive && sb.breakEndsAt && now >= sb.breakEndsAt) {
        cinemaState.scheduledBreak = null;
        resumeCinemaVideoAfterBreak();
        io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

        const resumeMsg: ChatMessage = {
          id: `brk-end-${now}`,
          senderId: 'system',
          username: 'Intermission Bell',
          color: '#10b981',
          text: '🎬 Scheduled intermission has ended! Resuming movie playback.',
          timestamp: now
        };
        chatMessages.push(resumeMsg);
        io.emit('chat:new_message', resumeMsg);
      } else if (!sb.isActive) {
        let shouldTrigger = false;
        if (
          sb.mode === 'video_timestamp' &&
          typeof sb.targetVideoSeconds === 'number' &&
          cinemaState.playing &&
          !cinemaState.isPaused
        ) {
          const currentSec = getCalculatedCinemaTime();
          if (currentSec >= sb.targetVideoSeconds) {
            shouldTrigger = true;
          }
        } else if (sb.mode === 'clock_time' && sb.targetClockTime) {
          const d = new Date(now);
          const hh = String(d.getHours()).padStart(2, '0');
          const mm = String(d.getMinutes()).padStart(2, '0');
          if (`${hh}:${mm}` === sb.targetClockTime) {
            shouldTrigger = true;
          }
        }

        if (shouldTrigger) {
          sb.isActive = true;
          sb.breakStartedAt = now;
          sb.breakEndsAt = now + sb.durationMinutes * 60 * 1000;
          pauseCinemaVideoForBreak();
          io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

          const breakMsg: ChatMessage = {
            id: `brk-start-${now}`,
            senderId: 'system',
            username: 'Intermission Bell',
            color: '#f59e0b',
            text: `🍿 Intermission Break started (${sb.durationMinutes} min): ${sb.reason}`,
            timestamp: now
          };
          chatMessages.push(breakMsg);
          io.emit('chat:new_message', breakMsg);
        }
      }
    }

    if (!cinemaState.isPaused && cinemaState.playing && cinemaState.duration > 0) {
      const targetSeconds = (now - cinemaState.startedAt) / 1000;
      if (targetSeconds >= cinemaState.duration) {
        advanceToNextVideo(false);
      }
    }
  }, 1000);

  // Ghost Avatar Sweeper: Periodically purge any dead or duplicate sockets (newest connection wins)
  setInterval(() => {
    const seenUids = new Set<string>();

    for (const [pId, p] of Array.from(players.entries()).reverse()) {
      const sock = io.sockets.sockets.get(pId);
      const isDead = !sock || !sock.connected;
      const isDuplicate = Boolean(p.uid) && seenUids.has(p.uid!);

      if (isDead || isDuplicate) {
        players.delete(pId);
        io.emit('player:left', { id: pId });
        if (sock && sock.connected) {
          sock.disconnect(true);
        }
      } else {
        if (p.uid) seenUids.add(p.uid);
      }
    }
  }, 5000);

  function getZone(z: number): 'Lobby' | 'Corridor' | 'Theater' {
    if (z >= 0.2) return 'Lobby';
    if (z <= -4.0) return 'Theater';
    return 'Corridor';
  }

  function isStaff(player?: PlayerState): boolean {
    return !!player && (player.role === 'admin' || player.role === 'moderator');
  }

  function canControlMedia(player?: PlayerState): boolean {
    if (serverSettings.queueControlMode === 'public') return true;
    return isStaff(player);
  }

  io.on('connection', (socket: Socket) => {
    // Send initial server settings on socket connect
    socket.emit('server:settings_updated', serverSettings);

    // 1. User joins or seamlessly reconnects to cinema
    socket.on(
      'player:join',
      (data: {
        uid?: string;
        email?: string;
        role?: UserRole;
        universityDomain?: string;
        username: string;
        color: string;
        avatarConfig?: any;
        position?: [number, number, number];
        rotation?: number;
        isSitting?: boolean;
        isBed?: boolean;
        seatId?: string;
        isSelfMuted?: boolean;
        isReconnect?: boolean;
      }) => {
        const username = (data.username || `Player_${socket.id.slice(0, 4)}`).trim().slice(0, 24);
        const matchedAcc = data.uid ? findAccountByIdentifier(data.uid) : undefined;
        const uid = (data.uid || matchedAcc?.uid || `guest_${socket.id}`).trim().slice(0, 128);
        const cleanEmail = (data.email || matchedAcc?.email || '').trim().toLowerCase();
        const color = data.color || '#3b82f6';
        const emailDomain = (data.universityDomain || extractDomain(cleanEmail || username)).slice(0, 64);

        const clientIp = getClientIp(socket);
        const existingRecord = registeredUsers.get(uid);
        const isIpBanned = bannedIPs.has(clientIp);
        const isUidBanned = bannedUIDs.has(uid) || (existingRecord && existingRecord.isBanned);

        if (isIpBanned || isUidBanned) {
          const matchingBan = Array.from(bannedRecords.values()).find(
            (b) => (b.uid && b.uid === uid) || (b.ip && b.ip === clientIp)
          );
          socket.emit('mod:kicked', {
            reason:
              matchingBan?.reason ||
              'Your account or IP address has been banned from this cinema server by an administrator.'
          });
          socket.disconnect(true);
          return;
        }

        // Authoritative server role resolution
        let role: UserRole = 'user';
        if (
          username.toLowerCase() === 'admin' ||
          uid === defaultAdminUid ||
          cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
          matchedAcc?.role === 'admin'
        ) {
          role = 'admin';
        } else if (existingRecord) {
          role = existingRecord.role;
        } else if (matchedAcc) {
          role = matchedAcc.role;
        } else if (data.role === 'admin' || data.role === 'moderator') {
          role = data.role;
        }

        const isMutedChat = existingRecord ? existingRecord.isMutedChat : false;
        const isMutedVoice = existingRecord ? existingRecord.isMutedVoice : false;

        const userRecord: RegisteredUserRecord = {
          uid,
          username,
          emailDomain,
          role,
          color,
          isMutedChat,
          isMutedVoice,
          isBanned: false,
          ip: clientIp,
          lastSeenAt: Date.now()
        };
        registeredUsers.set(uid, userRecord);

        const avatarConfig = sanitizeAvatarConfig(data.avatarConfig, color);

        // Anti-Duplication: Purge any existing session with the same socket ID or same UID
        let stalePlayerPos: [number, number, number] | null = null;
        let stalePlayerRot: number | null = null;
        let stalePlayerSitting = false;
        let stalePlayerSeatId: string | undefined = undefined;

        for (const [existingSockId, existingPlayer] of Array.from(players.entries())) {
          const isSameSocket = existingSockId === socket.id;
          const isSameUid = Boolean(uid && existingPlayer.uid && existingPlayer.uid === uid);

          if (isSameSocket || isSameUid) {
            stalePlayerPos = existingPlayer.position;
            stalePlayerRot = existingPlayer.rotation;
            stalePlayerSitting = existingPlayer.isSitting;
            stalePlayerSeatId = existingPlayer.seatId;

            players.delete(existingSockId);
            socket.broadcast.emit('player:left', { id: existingSockId });

            if (existingSockId !== socket.id) {
              const oldSock = io.sockets.sockets.get(existingSockId);
              if (oldSock) {
                oldSock.disconnect(true);
              }
            }
          }
        }

        const hasValidCachedPos =
          Array.isArray(data.position) &&
          data.position.length === 3 &&
          data.position.every((n) => typeof n === 'number' && Number.isFinite(n));

        // Spawn on the unobstructed central red velvet runner in front of the main entrance (or resume stale position)
        const spawnPos: [number, number, number] = hasValidCachedPos
          ? [data.position![0], data.position![1], data.position![2]]
          : stalePlayerPos
          ? [stalePlayerPos[0], stalePlayerPos[1], stalePlayerPos[2]]
          : [(Math.random() - 0.5) * 1.8, 0, 18.5 + (Math.random() - 0.5) * 1.5];

        const spawnRot =
          typeof data.rotation === 'number' && Number.isFinite(data.rotation)
            ? data.rotation
            : stalePlayerRot !== null
            ? stalePlayerRot
            : 0;
        const isSitting = !!data.isSitting && !!data.seatId
          ? true
          : stalePlayerSitting && stalePlayerSeatId
          ? true
          : false;
        const seatId = isSitting ? (data.seatId || stalePlayerSeatId) : undefined;
        const isBed = isSitting && seatId ? seatId.startsWith('bed-') : false;

        const newPlayer: PlayerState = {
          id: socket.id,
          uid,
          username,
          color,
          role,
          universityDomain: emailDomain,
          isMutedChat,
          isMutedVoice,
          isSelfMuted: !!data.isSelfMuted,
          isBanned: false,
          avatarConfig,
          position: spawnPos,
          rotation: spawnRot,
          isWalking: false,
          isSitting,
          isBed,
          seatId,
          activeEmote: null,
          zone: getZone(spawnPos[2]),
          lastActionTime: Date.now()
        };

        players.set(socket.id, newPlayer);

        socket.emit('init', {
          selfId: socket.id,
          selfRole: role,
          players: Array.from(players.values()),
          cinemaState: getSyncedCinemaState(),
          queue: videoQueue,
          chatMessages: chatMessages.slice(-50),
          serverSettings
        });

        socket.broadcast.emit('player:joined', newPlayer);

        if (!data.isReconnect) {
          addAuditLog({
            actorUid: uid,
            actorUsername: username,
            actorRole: role,
            actionType: 'join',
            targetUsername: username,
            details: `Joined server as ${role.toUpperCase()}`
          });
        } else {
          broadcastAdminSync();
        }
      }
    );

    // 1b. Real-time avatar & custom username update synchronization
    socket.on(
      'player:update_avatar',
      (data: { avatarConfig: any; username?: string }) => {
        const player = players.get(socket.id);
        if (!player) return;

        if (data.username && typeof data.username === 'string') {
          const cleanName = data.username.trim().slice(0, 24);
          if (cleanName.length >= 2) {
            player.username = cleanName;
            const reg = registeredUsers.get(player.uid);
            if (reg) reg.username = cleanName;
            io.emit('player:username_updated', {
              id: socket.id,
              username: player.username
            });
          }
        }

        if (data.avatarConfig) {
          player.avatarConfig = sanitizeAvatarConfig(data.avatarConfig, player.color);
          if (player.avatarConfig.outfitColor) {
            player.color = player.avatarConfig.outfitColor;
            const reg = registeredUsers.get(player.uid);
            if (reg) reg.color = player.color;
          }
        }

        io.emit('player:avatar_updated', {
          id: socket.id,
          username: player.username,
          avatarConfig: player.avatarConfig,
          color: player.color
        });
        broadcastAdminSync();
      }
    );

    socket.on('player:update_username', (data: { username?: string }) => {
      const player = players.get(socket.id);
      if (!player || !data?.username) return;
      const cleanName = String(data.username).trim().slice(0, 24);
      if (cleanName.length >= 2) {
        player.username = cleanName;
        const reg = registeredUsers.get(player.uid);
        if (reg) reg.username = cleanName;
        io.emit('player:username_updated', {
          id: socket.id,
          username: player.username
        });
        broadcastAdminSync();
      }
    });

    // 1c. Real-time self-microphone mute state synchronization
    socket.on('player:voice_state', (data: { isSelfMuted?: boolean }) => {
      const player = players.get(socket.id);
      if (!player) return;
      player.isSelfMuted = !!data?.isSelfMuted;
      io.emit('player:voice_state_updated', {
        id: socket.id,
        isSelfMuted: player.isSelfMuted
      });
    });

    // 2. Real-time player movement & rotation (automatically clears activeEmote on walk/sit)
    socket.on(
      'player:move',
      (data: {
        position: [number, number, number];
        rotation: number;
        isWalking?: boolean;
        isSitting: boolean;
        isBed?: boolean;
        seatId?: string;
      }) => {
        const player = players.get(socket.id);
        if (!player) return;

        player.position = data.position;
        player.rotation = data.rotation;
        player.isWalking = !!data.isWalking;
        player.isSitting = data.isSitting;
        player.isBed = data.isSitting ? (!!data.isBed || Boolean(data.seatId?.startsWith('bed-'))) : false;
        player.seatId = data.seatId;
        player.zone = getZone(data.position[2]);
        player.lastActionTime = Date.now();

        if (player.isWalking && player.activeEmote) {
          player.activeEmote = null;
          io.emit('player-emote', { id: socket.id, emoteName: null });
        }

        socket.broadcast.emit('player:moved', {
          id: socket.id,
          position: player.position,
          rotation: player.rotation,
          isWalking: player.isWalking,
          isSitting: player.isSitting,
          isBed: player.isBed,
          seatId: player.seatId,
          activeEmote: player.activeEmote,
          zone: player.zone
        });
      }
    );

    // 3. Video state & playback synchronization (Enforces Queue Control Mode)
    socket.on(
      'video:set',
      (data: { videoId: string; title: string; url: string; duration?: number }) => {
        const player = players.get(socket.id);
        if (!player) return;

        if (!canControlMedia(player)) {
          socket.emit('permission:denied', {
            message:
              'Queue Control Mode is currently set to Staff Only (Admins & Moderators). Regular users cannot change or play videos.'
          });
          return;
        }

        const username = player.username;
        const color = player.color;
        const dur = data.duration || KNOWN_DURATIONS[data.videoId] || 0;

        const now = Date.now();
        lastAdvanceAt = now;
        cinemaState = {
          videoId: data.videoId,
          title: data.title || 'Custom Video',
          url: data.url,
          duration: dur,
          playing: true,
          isPaused: false,
          currentTime: 0,
          pausedAtElapsed: 0,
          startedAt: now,
          serverTime: now,
          requestedBy: username,
          requestedByColor: color,
          scheduledBreak: cinemaState.scheduledBreak
        };

        io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

        if (isStaff(player)) {
          addAuditLog({
            actorUid: player.uid,
            actorUsername: player.username,
            actorRole: player.role,
            actionType: 'media_control',
            targetUsername: cinemaState.title,
            details: `Loaded video "${cinemaState.title}" (${data.videoId})`
          });
        }

        const videoMsg: ChatMessage = {
          id: `vid-${Date.now()}`,
          senderId: 'system',
          username: 'Projector',
          color: '#f59e0b',
          text: `Now Playing: "${cinemaState.title}" requested by ${username}.`,
          timestamp: Date.now()
        };
        chatMessages.push(videoMsg);
        io.emit('chat:new_message', videoMsg);
      }
    );

    socket.on('video:duration', (data: { videoId: string; duration: number }) => {
      if (
        data.videoId === cinemaState.videoId &&
        typeof data.duration === 'number' &&
        data.duration > 5 &&
        cinemaState.duration === 0
      ) {
        cinemaState.duration = Math.ceil(data.duration);
        KNOWN_DURATIONS[data.videoId] = cinemaState.duration;
      }
    });

    socket.on('video:request_sync', () => {
      socket.emit('video:sync', { cinemaState: getSyncedCinemaState() });
    });

    socket.on('video:ended', (data: { videoId: string }) => {
      if (data.videoId === cinemaState.videoId) {
        const elapsed = getCalculatedCinemaTime();
        const minRequiredElapsed =
          cinemaState.duration > 10 ? Math.max(5, cinemaState.duration - 6) : 5;
        if (elapsed >= minRequiredElapsed) {
          advanceToNextVideo(false);
        }
      }
    });

    socket.on('video:playback', (data: { playing: boolean; currentTime?: number }) => {
      const player = players.get(socket.id);
      if (!player) return;

      if (!canControlMedia(player)) {
        socket.emit('permission:denied', {
          message:
            'Queue Control Mode is set to Staff Only (Admins & Moderators). Only staff can pause or resume playback.'
        });
        return;
      }

      const now = Date.now();
      const elapsed =
        typeof data.currentTime === 'number' ? data.currentTime : getCalculatedCinemaTime();

      if (data.playing) {
        cinemaState.playing = true;
        cinemaState.isPaused = false;
        cinemaState.pausedAtElapsed = elapsed;
        cinemaState.currentTime = elapsed;
        cinemaState.startedAt = now - elapsed * 1000;
      } else {
        cinemaState.playing = false;
        cinemaState.isPaused = true;
        cinemaState.pausedAtElapsed = elapsed;
        cinemaState.currentTime = elapsed;
      }

      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

      if (isStaff(player)) {
        addAuditLog({
          actorUid: player.uid,
          actorUsername: player.username,
          actorRole: player.role,
          actionType: 'media_control',
          targetUsername: cinemaState.title,
          details: `${data.playing ? 'Resumed' : 'Paused'} video at ${Math.floor(elapsed)}s`
        });
      }
    });

    const handleMediaSeek = (data: { targetSeconds?: number; currentTime?: number }) => {
      const player = players.get(socket.id);
      if (!canControlMedia(player)) {
        socket.emit('permission:denied', {
          message: 'Queue Control Mode is set to Staff Only (Admins & Moderators).'
        });
        return;
      }

      const rawTarget =
        typeof data?.targetSeconds === 'number'
          ? data.targetSeconds
          : typeof data?.currentTime === 'number'
          ? data.currentTime
          : 0;
      const target = Math.max(0, rawTarget);
      const now = Date.now();
      cinemaState.currentTime = target;
      cinemaState.pausedAtElapsed = target;
      cinemaState.startedAt = now - target * 1000;
      cinemaState.serverTime = now;

      const synced = getSyncedCinemaState();
      io.emit('media:seek', { targetSeconds: target, cinemaState: synced });
      io.emit('video:updated', { cinemaState: synced });
    };

    socket.on('media:seek', handleMediaSeek);
    socket.on('video:seek', handleMediaSeek);

    socket.on(
      'queue:add',
      (data: { videoId: string; title: string; url: string; duration?: number }) => {
        const player = players.get(socket.id);
        if (!canControlMedia(player)) {
          socket.emit('permission:denied', {
            message:
              'Queue Control Mode is set to Staff Only (Admins & Moderators). Regular users cannot add videos to the queue.'
          });
          return;
        }

        const item: QueueItem = {
          id: `q-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          videoId: data.videoId,
          title: data.title || 'Queued Video',
          url: data.url,
          duration: data.duration || KNOWN_DURATIONS[data.videoId] || 0,
          addedBy: player ? player.username : 'Anonymous',
          addedByColor: player ? player.color : '#3b82f6'
        };
        videoQueue.push(item);
        io.emit('queue:updated', videoQueue);

        const queueMsg: ChatMessage = {
          id: `qmsg-${Date.now()}`,
          senderId: 'system',
          username: 'Queue',
          color: '#38bdf8',
          text: `Added "${item.title}" to the video queue.`,
          timestamp: Date.now()
        };
        chatMessages.push(queueMsg);
        io.emit('chat:new_message', queueMsg);
      }
    );

    socket.on('queue:skip', () => {
      const player = players.get(socket.id);
      if (!canControlMedia(player)) {
        socket.emit('permission:denied', {
          message:
            'Queue Control Mode is set to Staff Only (Admins & Moderators). Regular users cannot skip videos.'
        });
        return;
      }

      if (player && isStaff(player)) {
        addAuditLog({
          actorUid: player.uid,
          actorUsername: player.username,
          actorRole: player.role,
          actionType: 'media_control',
          targetUsername: cinemaState.title,
          details: `Skipped current video "${cinemaState.title}"`
        });
      }
      advanceToNextVideo(true);
    });

    // =========================================================================
    // 4. Hierarchical Admin & Moderator Actions (Server-Side Verified)
    // =========================================================================

    socket.on('admin:request_sync', () => {
      const caller = players.get(socket.id);
      if (!isStaff(caller)) return;
      broadcastAdminSync();
    });

    // Update Global Server Settings (Queue Control Mode & Auth Mode)
    socket.on(
      'admin:update_server_settings',
      (data: {
        authMode?: AuthAccessMode;
        queueControlMode?: QueueControlMode;
        whitelistedIdentifiers?: string[];
        lightingMode?: CinemaLightingMode;
      }) => {
        const caller = players.get(socket.id);
        if (!caller || !isStaff(caller)) {
          socket.emit('mod:error', {
            message: 'Only Cinema Staff can update room settings.'
          });
          return;
        }

        // Only Admins can toggle Auth Mode / Whitelist; both Admins and Mods can toggle Queue Control Mode
        if (data.authMode && caller.role === 'admin') {
          serverSettings.authMode = data.authMode;
        }
        if (Array.isArray(data.whitelistedIdentifiers) && caller.role === 'admin') {
          const cleaned = Array.from(
            new Set([
              'admin',
              ...data.whitelistedIdentifiers.map((s) => String(s).trim()).filter(Boolean)
            ])
          );
          serverSettings.whitelistedIdentifiers = cleaned;
        }
        if (data.queueControlMode) {
          serverSettings.queueControlMode = data.queueControlMode;
        }
        if (data.lightingMode) {
          const validModes: CinemaLightingMode[] = ['auto', 'cinema_dim', 'concert_mode', 'maintenance'];
          if (validModes.includes(data.lightingMode)) {
            serverSettings.lightingMode = data.lightingMode;
            io.emit('server:lighting_updated', { lightingMode: data.lightingMode });
          }
        }

        io.emit('server:settings_updated', serverSettings);
        broadcastAdminSync();

        addAuditLog({
          actorUid: caller.uid,
          actorUsername: caller.username,
          actorRole: caller.role,
          actionType: 'settings_change',
          targetUsername: 'Server Config',
          details: `Auth: ${serverSettings.authMode}, Queue: ${serverSettings.queueControlMode}, Lighting: ${serverSettings.lightingMode || 'auto'}`
        });
      }
    );

    // Tab 1: Staff Lighting Preset Trigger (Mod + Admin)
    socket.on('admin:set_lighting', (data: { lightingMode: CinemaLightingMode }) => {
      const caller = players.get(socket.id);
      if (!caller || !isStaff(caller)) {
        socket.emit('mod:error', {
          message: 'Only Cinema Staff (Admin & Moderators) can trigger lighting modes.'
        });
        return;
      }

      const validModes: CinemaLightingMode[] = ['auto', 'cinema_dim', 'concert_mode', 'maintenance'];
      if (!validModes.includes(data.lightingMode)) return;

      serverSettings.lightingMode = data.lightingMode;
      io.emit('server:lighting_updated', { lightingMode: data.lightingMode });
      io.emit('server:settings_updated', serverSettings);
      broadcastAdminSync();

      const modeLabels: Record<CinemaLightingMode, string> = {
        auto: 'Auto (Cinema Default)',
        cinema_dim: 'Cinema Dim',
        concert_mode: 'Concert Mode',
        maintenance: 'Maintenance Lights'
      };

      addAuditLog({
        actorUid: caller.uid,
        actorUsername: caller.username,
        actorRole: caller.role,
        actionType: 'lighting_change',
        targetUsername: 'Theatre Lights',
        details: `Triggered lighting mode: ${modeLabels[data.lightingMode]}`
      });

      const sysMsg: ChatMessage = {
        id: `light-${Date.now()}`,
        senderId: 'system',
        username: 'Lighting System',
        color: '#fbbf24',
        text: `💡 ${caller.username} set cinema lighting to "${modeLabels[data.lightingMode]}".`,
        timestamp: Date.now()
      };
      chatMessages.push(sysMsg);
      io.emit('chat:new_message', sysMsg);
    });

    // Scheduled Intermission Break Handlers (Accessible via Media Modal [U], Staff Dashboard [P] & Projection Booth)
    const handleSetBreakSocket = (data: {
      mode: 'video_timestamp' | 'clock_time' | 'immediate';
      targetVideoSeconds?: number;
      targetClockTime?: string;
      durationMinutes: number;
      reason?: string;
    }) => {
      const caller = players.get(socket.id);
      if (!caller || !canControlMedia(caller)) {
        socket.emit('permission:denied', {
          message: 'Queue Control Mode is set to Staff Only. Ask staff to trigger an intermission.'
        });
        return;
      }

      const durMins = Math.max(1, Math.min(60, Number(data.durationMinutes) || 5));
      const reason = (data.reason || 'Sinema Molası & Mısır Arası (Popcorn Intermission)').trim().slice(0, 120);
      const now = Date.now();
      const isImmediate = data.mode === 'immediate';

      cinemaState.scheduledBreak = {
        id: `brk-${now}`,
        mode: data.mode,
        targetVideoSeconds: data.targetVideoSeconds,
        targetClockTime: data.targetClockTime,
        durationMinutes: durMins,
        reason,
        scheduledBy: caller.username,
        isActive: isImmediate,
        breakStartedAt: isImmediate ? now : undefined,
        breakEndsAt: isImmediate ? now + durMins * 60 * 1000 : undefined
      };

      if (isImmediate) {
        pauseCinemaVideoForBreak();
      }

      io.emit('video:updated', { cinemaState });

      addAuditLog({
        actorUid: caller.uid,
        actorUsername: caller.username,
        actorRole: caller.role,
        actionType: 'scheduled_break',
        targetUsername: 'All Players',
        details: isImmediate
          ? `Started immediate ${durMins}m break: "${reason}"`
          : data.mode === 'clock_time'
          ? `Scheduled ${durMins}m break at ${data.targetClockTime}: "${reason}"`
          : `Scheduled ${durMins}m break at video minute ${Math.round((data.targetVideoSeconds || 0) / 60)}m`
      });

      const sysMsg: ChatMessage = {
        id: `brk-plan-${now}`,
        senderId: 'system',
        username: 'Intermission Bell',
        color: '#f59e0b',
        text: isImmediate
          ? `🍿 ${caller.username} ${durMins} dakikalık sinema molası başlattı: ${reason}`
          : `⏰ ${caller.username} ${durMins} dakikalık sinema molası planladı (${
              data.mode === 'clock_time'
                ? `Saat: ${data.targetClockTime}`
                : `Video Dakikası: ${Math.floor((data.targetVideoSeconds || 0) / 60)}dk ${Math.floor((data.targetVideoSeconds || 0) % 60)}sn`
            }).`,
        timestamp: now
      };
      chatMessages.push(sysMsg);
      io.emit('chat:new_message', sysMsg);
    };

    const handleClearBreakSocket = () => {
      const caller = players.get(socket.id);
      if (!caller || !canControlMedia(caller)) {
        socket.emit('permission:denied', {
          message: 'Queue Control Mode is set to Staff Only.'
        });
        return;
      }

      const wasActive = cinemaState.scheduledBreak?.isActive;
      cinemaState.scheduledBreak = null;
      if (wasActive) {
        resumeCinemaVideoAfterBreak();
      }
      io.emit('video:updated', { cinemaState });

      addAuditLog({
        actorUid: caller.uid,
        actorUsername: caller.username,
        actorRole: caller.role,
        actionType: 'scheduled_break',
        targetUsername: 'All Players',
        details: 'Cancelled scheduled/active intermission break and resumed movie'
      });

      const resumeMsg: ChatMessage = {
        id: `brk-resumed-${Date.now()}`,
        senderId: 'system',
        username: 'Intermission Bell',
        color: '#10b981',
        text: `🎬 ${caller.username} arayı sonlandırdı, film devam ediyor!`,
        timestamp: Date.now()
      };
      chatMessages.push(resumeMsg);
      io.emit('chat:new_message', resumeMsg);
    };

    socket.on('mod:set_break', handleSetBreakSocket);
    socket.on('media:set_break', handleSetBreakSocket);
    socket.on('mod:clear_break', handleClearBreakSocket);
    socket.on('media:clear_break', handleClearBreakSocket);

    // Tab 2: User Moderation - Mute Chat / Mute Voice (Mod + Admin, with strict hierarchy protection)
    socket.on(
      'mod:mute_user',
      (data: { targetSocketId?: string; targetUid?: string; muteType: 'chat' | 'voice'; muted: boolean }) => {
        const caller = players.get(socket.id);
        if (!isStaff(caller)) return;

        let targetPlayer = data.targetSocketId ? players.get(data.targetSocketId) : undefined;
        if (!targetPlayer && data.targetUid) {
          for (const p of players.values()) {
            if (p.uid === data.targetUid) {
              targetPlayer = p;
              break;
            }
          }
        }

        const targetUid = targetPlayer?.uid || data.targetUid || '';
        const targetRecord = registeredUsers.get(targetUid);
        const targetRole: UserRole = targetPlayer?.role || targetRecord?.role || 'user';
        const targetName = targetPlayer?.username || targetRecord?.username || 'User';

        if (caller!.role === 'moderator' && targetRole !== 'user') {
          socket.emit('mod:error', {
            message: 'Moderators cannot restrict or modify other Moderators or Admins.'
          });
          return;
        }

        if (targetPlayer) {
          if (data.muteType === 'chat') {
            targetPlayer.isMutedChat = data.muted;
          } else {
            targetPlayer.isMutedVoice = data.muted;
            io.to(targetPlayer.id).emit('mod:voice_mute_enforced', {
              isMutedVoice: data.muted
            });
          }
          io.emit('player:moderation_updated', {
            id: targetPlayer.id,
            uid: targetPlayer.uid,
            role: targetPlayer.role,
            isMutedChat: targetPlayer.isMutedChat,
            isMutedVoice: targetPlayer.isMutedVoice
          });
        }

        if (targetRecord) {
          if (data.muteType === 'chat') targetRecord.isMutedChat = data.muted;
          else targetRecord.isMutedVoice = data.muted;
        }

        addAuditLog({
          actorUid: caller!.uid,
          actorUsername: caller!.username,
          actorRole: caller!.role,
          actionType: data.muteType === 'chat' ? 'mute_chat' : 'mute_voice',
          targetUsername: targetName,
          details: `${data.muted ? 'Muted' : 'Unmuted'} ${data.muteType} for ${targetName}`
        });
      }
    );

    // Tab 2: Kick / Ban User from Server (Mod + Admin, with strict hierarchy protection)
    socket.on(
      'mod:kick_ban',
      (data: { targetSocketId?: string; targetUid?: string; ban: boolean; reason?: string }) => {
        const caller = players.get(socket.id);
        if (!isStaff(caller)) return;

        let targetPlayer = data.targetSocketId ? players.get(data.targetSocketId) : undefined;
        if (!targetPlayer && data.targetUid) {
          for (const p of players.values()) {
            if (p.uid === data.targetUid) {
              targetPlayer = p;
              break;
            }
          }
        }

        const targetUid = targetPlayer?.uid || data.targetUid || '';
        const targetRecord = registeredUsers.get(targetUid);
        const targetRole: UserRole = targetPlayer?.role || targetRecord?.role || 'user';
        const targetName = targetPlayer?.username || targetRecord?.username || 'User';

        if (caller!.role === 'moderator' && targetRole !== 'user') {
          socket.emit('mod:error', {
            message: 'Moderators cannot kick or ban other Moderators or Admins.'
          });
          return;
        }

        if (targetUid === caller!.uid) return;

        if (targetRecord) {
          targetRecord.isBanned = data.ban;
        }

        if (targetPlayer) {
          io.to(targetPlayer.id).emit('mod:kicked', {
            reason:
              data.reason ||
              (data.ban
                ? `You have been banned from TheatreTogether by ${caller!.username}.`
                : `You have been kicked from the cinema by ${caller!.username}.`)
          });
          const targetSock = io.sockets.sockets.get(targetPlayer.id);
          players.delete(targetPlayer.id);
          io.emit('player:left', { id: targetPlayer.id });
          targetSock?.disconnect(true);
        }

        if (data.ban) {
          const targetSock = targetPlayer ? io.sockets.sockets.get(targetPlayer.id) : undefined;
          const targetIp = targetSock ? getClientIp(targetSock) : (targetRecord?.ip || '');
          const banId = `ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const banRecord: BannedRecord = {
            id: banId,
            uid: targetUid || undefined,
            ip: targetIp || undefined,
            username: targetName,
            reason: data.reason || 'Kicked and banned by staff',
            bannedBy: caller!.username,
            bannedByUid: caller!.uid,
            bannedAt: Date.now()
          };
          bannedRecords.set(banId, banRecord);
          if (targetIp) bannedIPs.add(targetIp);
          if (targetUid) bannedUIDs.add(targetUid);
          saveBans();
          io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
        }

        addAuditLog({
          actorUid: caller!.uid,
          actorUsername: caller!.username,
          actorRole: caller!.role,
          actionType: data.ban ? 'ban' : 'kick_ban',
          targetUsername: targetName,
          details: `${data.ban ? 'Banned' : 'Kicked'} ${targetName} (${data.reason || 'Policy violation'})`
        });
      }
    );

    // Direct Ban Manager socket actions
    socket.on('admin:ban_user', (data: { uid?: string; ip?: string; username?: string; reason?: string }) => {
      const caller = players.get(socket.id);
      if (!isStaff(caller)) return;

      const cleanUid = String(data.uid || '').trim();
      const cleanIp = String(data.ip || '').trim();
      const cleanName = String(data.username || cleanUid || cleanIp || 'Banned User').trim().slice(0, 32);
      const cleanReason = String(data.reason || 'Admin tarafından yasaklandı').trim().slice(0, 160);

      if (!cleanUid && !cleanIp) return;
      if (cleanUid === defaultAdminUid || cleanName.toLowerCase() === 'admin') return;

      const banId = `ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const banRecord: BannedRecord = {
        id: banId,
        uid: cleanUid || undefined,
        ip: cleanIp || undefined,
        username: cleanName,
        reason: cleanReason,
        bannedBy: caller!.username,
        bannedByUid: caller!.uid,
        bannedAt: Date.now()
      };

      bannedRecords.set(banId, banRecord);
      if (cleanIp) bannedIPs.add(cleanIp);
      if (cleanUid) {
        bannedUIDs.add(cleanUid);
        const reg = registeredUsers.get(cleanUid);
        if (reg) reg.isBanned = true;
      }
      saveBans();

      // Kick matching connected players
      players.forEach((p, sockId) => {
        const pSock = io.sockets.sockets.get(sockId);
        const pIp = pSock ? getClientIp(pSock) : '';
        if ((cleanUid && p.uid === cleanUid) || (cleanIp && pIp === cleanIp)) {
          pSock?.emit('mod:kicked', { reason: cleanReason });
          players.delete(sockId);
          io.emit('player:left', { id: sockId });
          pSock?.disconnect(true);
        }
      });

      io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
      broadcastAdminSync();

      addAuditLog({
        actorUid: caller!.uid,
        actorUsername: caller!.username,
        actorRole: caller!.role,
        actionType: 'ban',
        targetUsername: cleanName,
        details: `Yasaklandı: ${cleanName} (UID: ${cleanUid || 'Yok'}, IP: ${cleanIp || 'Yok'}) - Sebep: ${cleanReason}`
      });
    });

    socket.on('admin:unban_user', (data: { banId?: string; uid?: string; ip?: string }) => {
      const caller = players.get(socket.id);
      if (!isStaff(caller)) return;

      const { banId, uid, ip } = data;
      let targetBan: BannedRecord | undefined;

      if (banId && bannedRecords.has(String(banId))) {
        targetBan = bannedRecords.get(String(banId));
      } else {
        for (const b of bannedRecords.values()) {
          if ((uid && b.uid === String(uid).trim()) || (ip && b.ip === String(ip).trim())) {
            targetBan = b;
            break;
          }
        }
      }

      const unbannedName = targetBan?.username || uid || ip || 'User';

      if (targetBan) {
        bannedRecords.delete(targetBan.id);
        if (targetBan.ip) bannedIPs.delete(targetBan.ip);
        if (targetBan.uid) {
          bannedUIDs.delete(targetBan.uid);
          const reg = registeredUsers.get(targetBan.uid);
          if (reg) reg.isBanned = false;
        }
      }
      if (uid) {
        bannedUIDs.delete(String(uid).trim());
        const reg = registeredUsers.get(String(uid).trim());
        if (reg) reg.isBanned = false;
      }
      if (ip) {
        bannedIPs.delete(String(ip).trim());
      }
      saveBans();

      io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
      broadcastAdminSync();

      addAuditLog({
        actorUid: caller!.uid,
        actorUsername: caller!.username,
        actorRole: caller!.role,
        actionType: 'unban',
        targetUsername: unbannedName,
        details: `Yasak kaldırıldı: ${unbannedName} (UID: ${uid || targetBan?.uid || 'Yok'}, IP: ${ip || targetBan?.ip || 'Yok'})`
      });
    });

    // Tab 4: Staff Management - Promote / Demote Moderator (Admin-only)
    socket.on(
      'admin:set_role',
      (data: { targetUid: string; newRole: 'moderator' | 'user' }) => {
        const caller = players.get(socket.id);
        if (!caller || caller.role !== 'admin') {
          socket.emit('mod:error', {
            message: 'Only Admins can promote or revoke Moderator privileges.'
          });
          return;
        }

        const targetRecord = registeredUsers.get(data.targetUid);
        if (targetRecord && targetRecord.role === 'admin') {
          return;
        }

        if (targetRecord) {
          targetRecord.role = data.newRole;
        }

        for (const acc of userAccounts.values()) {
          if (acc.uid === data.targetUid) {
            acc.role = data.newRole;
          }
        }

        let targetName = targetRecord?.username || data.targetUid;
        for (const p of players.values()) {
          if (p.uid === data.targetUid) {
            p.role = data.newRole;
            targetName = p.username;
            io.to(p.id).emit('player:role_updated', { role: data.newRole });
            io.emit('player:moderation_updated', {
              id: p.id,
              uid: p.uid,
              role: p.role,
              isMutedChat: p.isMutedChat,
              isMutedVoice: p.isMutedVoice
            });
          }
        }

        addAuditLog({
          actorUid: caller.uid,
          actorUsername: caller.username,
          actorRole: caller.role,
          actionType: 'role_change',
          targetUsername: targetName,
          details: `Changed ${targetName}'s role to ${data.newRole.toUpperCase()}`
        });
      }
    );

    // 5. Live Chat (Enforces Server-Side Chat Mute)
    socket.on('chat:send', (data: { text: string }) => {
      const player = players.get(socket.id);
      if (!player) return;

      if (player.isMutedChat) {
        socket.emit('chat:new_message', {
          id: `muted-${Date.now()}`,
          senderId: 'system',
          username: 'Moderation',
          color: '#ef4444',
          text: '🔇 You are currently muted in text chat by a moderator.',
          timestamp: Date.now()
        });
        return;
      }

      const cleanText = (data.text || '').trim().slice(0, 200);
      if (!cleanText) return;

      const message: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        senderId: socket.id,
        username: player.username,
        color: player.color,
        role: player.role,
        text: cleanText,
        timestamp: Date.now()
      };

      chatMessages.push(message);
      if (chatMessages.length > 80) chatMessages.shift();

      io.emit('chat:new_message', message);
    });

    // 6. Emote & Dance Wheel Sync + Reactions & Popcorn Grab
    socket.on('player-emote', (data: { emoteName?: string | null }) => {
      const player = players.get(socket.id);
      if (!player) return;

      const emoteName = data?.emoteName ? String(data.emoteName).slice(0, 24) : null;
      player.activeEmote = emoteName;

      io.emit('player-emote', {
        id: socket.id,
        emoteName
      });
    });

    socket.on('player:grab_popcorn', () => {
      const player = players.get(socket.id);
      if (!player) return;

      io.emit('player:popcorn_munched', {
        id: socket.id,
        username: player.username,
        timestamp: Date.now(),
        duration: 5000
      });
    });

    socket.on('reaction:send', (data: { emoji: string }) => {
      const player = players.get(socket.id);
      if (!player) return;

      io.emit('player:reaction', {
        id: socket.id,
        username: player.username,
        emoji: (data.emoji || '🍿').slice(0, 16),
        timestamp: Date.now()
      });
    });

    // 7. WebRTC Mesh Signaling + Live 3D Proximity Voice Stream Relay (Enforces Voice Mute)
    socket.on('webrtc:offer', (data: { to: string; offer: any }) => {
      const player = players.get(socket.id);
      if (player?.isMutedVoice) return;
      io.to(data.to).emit('webrtc:offer', {
        from: socket.id,
        offer: data.offer
      });
    });

    socket.on('webrtc:answer', (data: { to: string; answer: any }) => {
      io.to(data.to).emit('webrtc:answer', {
        from: socket.id,
        answer: data.answer
      });
    });

    socket.on('webrtc:ice-candidate', (data: { to: string; candidate: any }) => {
      io.to(data.to).emit('webrtc:ice-candidate', {
        from: socket.id,
        candidate: data.candidate
      });
    });

    socket.on(
      'voice:stream',
      (data: { pcm: ArrayBuffer | number[]; sampleRate?: number; level?: number }) => {
        const player = players.get(socket.id);
        if (!player || player.isMutedVoice || player.isSelfMuted) return;
        if (!data || !data.pcm) return;

        socket.broadcast.emit('voice:stream', {
          id: socket.id,
          pcm: data.pcm,
          sampleRate: data.sampleRate || 16000,
          level: typeof data.level === 'number' ? data.level : 0.5
        });
      }
    );

    socket.on('player:speaking', (data: { isSpeaking: boolean; level?: number }) => {
      const player = players.get(socket.id);
      if (!player) return;
      const canSpeak = !player.isMutedVoice && !player.isSelfMuted;
      socket.broadcast.emit('player:speaking_updated', {
        id: socket.id,
        isSpeaking: canSpeak && !!data?.isSpeaking,
        level: canSpeak && data?.isSpeaking ? Math.min(1, Math.max(0, Number(data.level) || 0.4)) : 0
      });
    });

    // 8. Disconnect
    socket.on('disconnect', () => {
      const player = players.get(socket.id);
      if (player) {
        players.delete(socket.id);
        socket.broadcast.emit('player:left', { id: socket.id, uid: player.uid });

        const reg = registeredUsers.get(player.uid);
        if (reg) reg.lastSeenAt = Date.now();

        addAuditLog({
          actorUid: player.uid,
          actorUsername: player.username,
          actorRole: player.role,
          actionType: 'leave',
          targetUsername: player.username,
          details: `Disconnected from cinema (${player.zone})`
        });
      }
    });
  });

  app.get('/health', (_req, res) => {
    res.status(200).send('OK');
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).send('ok');
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      playersCount: players.size,
      currentVideo: cinemaState.title,
      currentTime: getCalculatedCinemaTime(),
      serverSettings
    });
  });

  let viteMiddleware: any = null;

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    app.use((req, res, next) => {
      if (viteMiddleware) {
        return viteMiddleware(req, res, next);
      }
      if (req.method === 'GET' && (req.path === '/' || req.path === '/index.html')) {
        const builtIndex = path.resolve(__dirname, 'dist', 'index.html');
        const rootIndex = path.resolve(__dirname, 'index.html');
        if (fs.existsSync(builtIndex)) {
          return res.status(200).sendFile(builtIndex);
        }
        if (fs.existsSync(rootIndex)) {
          return res.status(200).sendFile(rootIndex);
        }
        return res.status(200).send('<!doctype html><html><body>Starting TheatreTogether...</body></html>');
      }
      next();
    });
  }

  // Bind port immediately on 0.0.0.0:(process.env.PORT || 3000) so Cloud Run startup probes pass immediately
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[TheatreTogether Server] Running on http://0.0.0.0:${PORT} (mode: ${isProd ? 'production' : 'development'})`);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    viteMiddleware = vite.middlewares;
  }
}

startServer().catch((err) => {
  console.error('[TheatreTogether Server] Failed to start:', err);
});
