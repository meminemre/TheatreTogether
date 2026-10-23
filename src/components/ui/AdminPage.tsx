import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Lock,
  User,
  KeyRound,
  Film,
  Ban,
  Users,
  Settings,
  Lightbulb,
  FileText,
  LogOut,
  ExternalLink,
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Sparkles,
  Wrench,
  Play,
  Pause,
  SkipForward
} from 'lucide-react';
import {
  BannedRecord,
  CinemaLightingMode,
  CinemaState,
  RegisteredUserRecord,
  ServerSettings,
  AuditLogItem,
  PlayerState
} from '../../types/cinema';
import { BanManager } from './BanManager';
import { extractYouTubeId } from '../../utils/youtube';

interface AdminPageProps {
  onEnterCinema: () => void;
  cinemaState?: CinemaState;
  serverSettings?: ServerSettings;
  lightingMode?: CinemaLightingMode;
  onSetLighting?: (mode: CinemaLightingMode) => void;
  onUpdateServerSettings?: (updates: Partial<ServerSettings>) => void;
  onPlayVideo?: (videoId: string, title: string, url: string) => void;
  onTogglePlayback?: () => void;
  onSkipVideo?: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  onEnterCinema,
  cinemaState,
  serverSettings: initialServerSettings,
  lightingMode: initialLightingMode = 'auto',
  onSetLighting,
  onUpdateServerSettings,
  onPlayVideo,
  onTogglePlayback,
  onSkipVideo
}) => {
  // Login State
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(() => {
    return sessionStorage.getItem('theatretogether_admin_auth') === 'true';
  });
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Active Tab
  const [activeTab, setActiveTab] = useState<'bans' | 'media' | 'lighting' | 'settings' | 'password'>('bans');

  // Change Password Modal/State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isChangingPass, setIsChangingPass] = useState(false);

  // Bans data
  const [bans, setBans] = useState<BannedRecord[]>([]);

  // Video state
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [mediaMsg, setMediaMsg] = useState('');

  // Lighting state
  const [lighting, setLighting] = useState<CinemaLightingMode>(initialLightingMode);

  // Server Settings state
  const [localSettings, setLocalSettings] = useState<ServerSettings>(
    initialServerSettings || {
      authMode: 'open_access',
      queueControlMode: 'public',
      whitelistedIdentifiers: ['admin'],
      lightingMode: 'auto'
    }
  );

  const fetchBans = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/bans');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.bans)) {
          setBans(data.bans);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (isAdminLoggedIn) {
      fetchBans();
    }
  }, [isAdminLoggedIn, fetchBans]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Giriş başarısız. Kullanıcı adı veya şifre hatalı.');
        return;
      }

      sessionStorage.setItem('theatretogether_admin_auth', 'true');
      setIsAdminLoggedIn(true);
      fetchBans();
    } catch {
      setLoginError('Sunucu ile iletişim kurulamadı. Lütfen tekrar deneyin.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('theatretogether_admin_auth');
    setIsAdminLoggedIn(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (newPassword.length < 3) {
      setPasswordError('Yeni şifre en az 3 karakter olmalıdır.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Yeni şifreler eşleşmiyor.');
      return;
    }

    setIsChangingPass(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newPassword
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setPasswordError(data.error || 'Şifre değiştirilemedi.');
        return;
      }

      setPasswordSuccess('Admin şifresi başarıyla güncellendi! Yeni şifreniz kaydedildi.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordSuccess('');
      }, 2500);
    } catch {
      setPasswordError('Bağlantı hatası oluştu.');
    } finally {
      setIsChangingPass(false);
    }
  };

  const handleBanUser = async (payload: {
    uid?: string;
    ip?: string;
    username?: string;
    reason?: string;
  }) => {
    try {
      const res = await fetch('/api/admin/ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        await fetchBans();
      }
    } catch {}
  };

  const handleUnbanUser = async (payload: { banId?: string; uid?: string; ip?: string }) => {
    try {
      const res = await fetch('/api/admin/unban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        await fetchBans();
      }
    } catch {}
  };

  const handlePlayVideoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMediaMsg('');
    const id = extractYouTubeId(videoUrl);
    if (!id) {
      setMediaMsg('Geçersiz YouTube URL adresi!');
      return;
    }
    const title = videoTitle.trim() || `YouTube Video (${id})`;
    if (onPlayVideo) {
      onPlayVideo(id, title, videoUrl);
      setMediaMsg('Video başarıyla başlatıldı!');
      setVideoUrl('');
      setVideoTitle('');
    }
  };

  const handleSetLightingMode = (mode: CinemaLightingMode) => {
    setLighting(mode);
    onSetLighting?.(mode);
    onUpdateServerSettings?.({ lightingMode: mode });
  };

  // If NOT logged in, show dedicated Admin Login Form
  if (!isAdminLoggedIn) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950 p-4 select-none">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6 text-white animate-in fade-in duration-200">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mx-auto">
              <Shield className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-black tracking-tight text-white">
              TheatreTogether Admin Paneli
            </h1>
            <p className="text-xs text-slate-400">
              Topluluk yönetimi, yasaklama ve sinema salonu kontrolü
            </p>
          </div>

          {/* Default Credentials Notice */}
          <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <KeyRound className="w-3.5 h-3.5" />
              <span>Varsayılan Giriş Bilgileri:</span>
            </div>
            <p className="text-[11px] text-blue-400">
              Kullanıcı adı: <strong className="font-mono text-white">admin</strong> · Şifre:{' '}
              <strong className="font-mono text-white">admin</strong>
            </p>
            <p className="text-[10px] text-slate-400">
              Giriş yaptıktan sonra panelden şifrenizi istediğiniz zaman değiştirebilirsiniz.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="block text-slate-300 font-medium">Kullanıcı Adı</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  placeholder="admin"
                  className="w-full h-[38px] pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-slate-700"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-slate-300 font-medium">Şifre</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="w-full h-[38px] pl-9 pr-10 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-slate-700 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs tracking-tight transition cursor-pointer shadow-lg shadow-rose-950/40 disabled:opacity-50"
            >
              {isLoggingIn ? 'Giriş Yapılıyor...' : 'Yönetici Girişi Yap'}
            </button>
          </form>

          <div className="pt-2 text-center border-t border-slate-800">
            <button
              type="button"
              onClick={onEnterCinema}
              className="text-xs text-slate-400 hover:text-white transition flex items-center justify-center gap-1.5 mx-auto"
            >
              <span>3D Sinemaya Dön</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // LOGGED IN ADMIN DASHBOARD VIEW
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white overflow-hidden select-none">
      {/* Top Admin Header Bar */}
      <header className="h-14 px-4 sm:px-6 bg-slate-900 border-b border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-black tracking-tight text-white flex items-center gap-2">
              <span>TheatreTogether Admin Paneli</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/30">
                ADMIN
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Change Password Button */}
          <button
            type="button"
            onClick={() => setShowPasswordModal(true)}
            className="h-[32px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-400" />
            <span>Şifre Değiştir</span>
          </button>

          {/* Enter 3D Cinema Button */}
          <button
            type="button"
            onClick={onEnterCinema}
            className="h-[32px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-emerald-950/40 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>3D Sinemaya Gir</span>
          </button>

          {/* Logout Button */}
          <button
            type="button"
            onClick={handleLogout}
            className="h-[32px] w-[32px] rounded-xl bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 border border-slate-700 transition flex items-center justify-center cursor-pointer"
            title="Çıkış Yap"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Sidebar Nav */}
        <aside className="w-full md:w-60 bg-slate-900/60 border-b md:border-b-0 md:border-r border-slate-800 p-3 flex md:flex-col gap-1.5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('bans')}
            className={`w-full h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition cursor-pointer text-left ${
              activeTab === 'bans'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Ban className="w-4 h-4 text-rose-400" />
            <span className="flex-1">Ban Manager</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-slate-800">
              {bans.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('media')}
            className={`w-full h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition cursor-pointer text-left ${
              activeTab === 'media'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Film className="w-4 h-4 text-amber-400" />
            <span>Medya & Video</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('lighting')}
            className={`w-full h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition cursor-pointer text-left ${
              activeTab === 'lighting'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Lightbulb className="w-4 h-4 text-cyan-400" />
            <span>Salon Işıkları</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('password')}
            className={`w-full h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition cursor-pointer text-left ${
              activeTab === 'password'
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <KeyRound className="w-4 h-4 text-indigo-400" />
            <span>Admin Şifresi</span>
          </button>
        </aside>

        {/* Content View */}
        <main className="flex-1 p-5 sm:p-6 overflow-y-auto">
          {/* TAB 1: BAN MANAGER */}
          {activeTab === 'bans' && (
            <div className="max-w-5xl mx-auto space-y-4">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">
                  Kalıcı Topluluk Yasak Yönetimi
                </h2>
                <p className="text-xs text-slate-400">
                  Kullanıcıları UID veya IP adresi bazında yasaklayabilir veya mevcut yasakları kaldırabilirsiniz.
                </p>
              </div>
              <BanManager
                bannedRecords={bans}
                onBanUser={handleBanUser}
                onUnbanUser={handleUnbanUser}
                currentUserRole="admin"
              />
            </div>
          )}

          {/* TAB 2: MEDIA PLAYBACK CONTROLS */}
          {activeTab === 'media' && (
            <div className="max-w-2xl mx-auto space-y-5">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">
                  Sinema Salonu Medya Kontrolü
                </h2>
                <p className="text-xs text-slate-400">
                  Salondaki ana ekranda oynatılacak YouTube videosunu ayarlayın veya oynatmayı duraklatın.
                </p>
              </div>

              {/* Current Video Info */}
              {cinemaState && (
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Şu An Oynatılan Video:</span>
                    <span className="font-mono text-emerald-400 font-semibold">
                      {cinemaState.playing && !cinemaState.isPaused ? '▶️ Oynatılıyor' : '⏸️ Duraklatıldı'}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white truncate">{cinemaState.title}</h3>
                  <div className="flex items-center gap-2 pt-2">
                    {onTogglePlayback && (
                      <button
                        type="button"
                        onClick={onTogglePlayback}
                        className="h-[32px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                      >
                        {cinemaState.playing && !cinemaState.isPaused ? (
                          <>
                            <Pause className="w-3.5 h-3.5 text-amber-400" />
                            <span>Duraklat</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Oynat</span>
                          </>
                        )}
                      </button>
                    )}
                    {onSkipVideo && (
                      <button
                        type="button"
                        onClick={onSkipVideo}
                        className="h-[32px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <SkipForward className="w-3.5 h-3.5 text-blue-400" />
                        <span>Sıradakine Geç</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Load URL Form */}
              <form onSubmit={handlePlayVideoSubmit} className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-xs">
                <h3 className="text-sm font-bold text-white">Yeni Video Yükle</h3>
                <div className="space-y-1.5">
                  <label className="block text-slate-300 font-medium">YouTube Video URL</label>
                  <input
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    required
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-slate-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-slate-300 font-medium">Video Başlığı (İsteğe Bağlı)</label>
                  <input
                    type="text"
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    placeholder="Film Başlığı"
                    className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-slate-700"
                  />
                </div>

                {mediaMsg && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                    {mediaMsg}
                  </div>
                )}

                <button
                  type="submit"
                  className="h-[36px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold transition cursor-pointer"
                >
                  Salonda Başlat
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: CINEMA LIGHTING */}
          {activeTab === 'lighting' && (
            <div className="max-w-2xl mx-auto space-y-4">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">
                  Sinema Aydınlatma Modları
                </h2>
                <p className="text-xs text-slate-400">
                  Tüm salondaki ambient ve spot ışıklarını canlı olarak değiştirin.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* Auto Mode */}
                <button
                  type="button"
                  onClick={() => handleSetLightingMode('auto')}
                  className={`p-4 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    lighting === 'auto'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Sun className="w-5 h-5 text-amber-400" />
                    {lighting === 'auto' && <Check className="w-4 h-4 text-amber-400" />}
                  </div>
                  <span className="font-bold text-white text-sm">Otomatik Sinema (Auto)</span>
                  <span className="text-[11px] text-slate-400 mt-1">
                    Film başlayınca ışıklar yavaşça kısılır, duraklatıldığında açılır.
                  </span>
                </button>

                {/* Cinema Dim */}
                <button
                  type="button"
                  onClick={() => handleSetLightingMode('cinema_dim')}
                  className={`p-4 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    lighting === 'cinema_dim'
                      ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Moon className="w-5 h-5 text-orange-400" />
                    {lighting === 'cinema_dim' && <Check className="w-4 h-4 text-orange-400" />}
                  </div>
                  <span className="font-bold text-white text-sm">Sinema Loş (Cinema Dim)</span>
                  <span className="text-[11px] text-slate-400 mt-1">
                    Sıcak sarı projeksiyon loşluğu, sinema atmosferine özel sabit kısık ışık.
                  </span>
                </button>

                {/* Concert Mode */}
                <button
                  type="button"
                  onClick={() => handleSetLightingMode('concert_mode')}
                  className={`p-4 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    lighting === 'concert_mode'
                      ? 'bg-fuchsia-500/15 border-fuchsia-500/40 text-fuchsia-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Sparkles className="w-5 h-5 text-fuchsia-400" />
                    {lighting === 'concert_mode' && <Check className="w-4 h-4 text-fuchsia-400" />}
                  </div>
                  <span className="font-bold text-white text-sm">Konser Modu (Concert)</span>
                  <span className="text-[11px] text-slate-400 mt-1">
                    Dinamik neon renk döngüsü (magenta, cyan, mor) ve ritmik parlamalar.
                  </span>
                </button>

                {/* Maintenance */}
                <button
                  type="button"
                  onClick={() => handleSetLightingMode('maintenance')}
                  className={`p-4 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    lighting === 'maintenance'
                      ? 'bg-blue-500/15 border-blue-500/40 text-blue-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Wrench className="w-5 h-5 text-blue-400" />
                    {lighting === 'maintenance' && <Check className="w-4 h-4 text-blue-400" />}
                  </div>
                  <span className="font-bold text-white text-sm">Bakım Işıkları (Maintenance)</span>
                  <span className="text-[11px] text-slate-400 mt-1">
                    Salon temizliği ve tam aydınlık için bembeyaz parlak projektörler.
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: CHANGE PASSWORD */}
          {activeTab === 'password' && (
            <div className="max-w-md mx-auto space-y-4">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">
                  Admin Şifresini Değiştir
                </h2>
                <p className="text-xs text-slate-400">
                  Varsayılan <code className="text-rose-400">admin</code> şifresini güvenli yeni bir şifre ile güncelleyin.
                </p>
              </div>

              <form onSubmit={handleChangePassword} className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="block text-slate-300 font-medium">Mevcut Şifre</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    placeholder="Mevcut şifreniz (varsayılan: admin)"
                    className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-slate-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-slate-300 font-medium">Yeni Şifre</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={3}
                    placeholder="En az 3 karakter"
                    className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-slate-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-slate-300 font-medium">Yeni Şifre (Tekrar)</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={3}
                    placeholder="Yeni şifreyi onaylayın"
                    className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-slate-700"
                  />
                </div>

                {passwordError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                {passwordSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{passwordSuccess}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isChangingPass}
                  className="w-full h-[38px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {isChangingPass ? 'Kaydediliyor...' : 'Şifreyi Güncelle'}
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Change Password Modal (if opened via Header button) */}
      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setShowPasswordModal(false)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-rose-400">
                <KeyRound className="w-5 h-5" />
                <h3 className="text-sm font-bold text-white">Admin Şifresini Değiştir</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="text-slate-400 hover:text-white text-xs"
              >
                Kapat
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">Mevcut Şifre</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  placeholder="Mevcut şifreniz"
                  className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">Yeni Şifre</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={3}
                  placeholder="En az 3 karakter"
                  className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">Yeni Şifre (Tekrar)</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={3}
                  placeholder="Yeni şifreyi onaylayın"
                  className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-slate-700"
                />
              </div>

              {passwordError && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400">
                  {passwordError}
                </div>
              )}

              {passwordSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                  {passwordSuccess}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="h-[34px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium transition cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isChangingPass}
                  className="h-[34px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  {isChangingPass ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
