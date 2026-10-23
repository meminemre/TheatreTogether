import React, { useState, useMemo } from 'react';
import {
  Ban,
  Search,
  Plus,
  Trash2,
  Copy,
  Check,
  ShieldAlert,
  Globe,
  User,
  Clock,
  Filter,
  X
} from 'lucide-react';
import { BannedRecord, UserRole } from '../../types/cinema';

interface BanManagerProps {
  bannedRecords: BannedRecord[];
  onBanUser: (payload: {
    uid?: string;
    ip?: string;
    username?: string;
    reason?: string;
  }) => Promise<boolean | void> | void;
  onUnbanUser: (payload: {
    banId?: string;
    uid?: string;
    ip?: string;
  }) => Promise<boolean | void> | void;
  currentUserRole?: UserRole;
}

export const BanManager: React.FC<BanManagerProps> = ({
  bannedRecords,
  onBanUser,
  onUnbanUser,
  currentUserRole = 'admin'
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'ip' | 'uid'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New Ban Form State
  const [newUid, setNewUid] = useState('');
  const [newIp, setNewIp] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newReason, setNewReason] = useState('Topluluk kurallarını ihlal (Troll / Rahatsızlık)');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [confirmUnbanId, setConfirmUnbanId] = useState<string | null>(null);

  const copyToClipboard = (text: string, idKey: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedId(idKey);
    setTimeout(() => {
      setCopiedId((prev) => (prev === idKey ? null : prev));
    }, 1800);
  };

  const filteredBans = useMemo(() => {
    return bannedRecords.filter((b) => {
      // Type filter
      if (filterType === 'ip' && !b.ip) return false;
      if (filterType === 'uid' && !b.uid) return false;

      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const matchName = b.username.toLowerCase().includes(q);
      const matchUid = (b.uid || '').toLowerCase().includes(q);
      const matchIp = (b.ip || '').toLowerCase().includes(q);
      const matchReason = (b.reason || '').toLowerCase().includes(q);
      const matchBannedBy = (b.bannedBy || '').toLowerCase().includes(q);

      return matchName || matchUid || matchIp || matchReason || matchBannedBy;
    });
  }, [bannedRecords, filterType, searchQuery]);

  const handleCreateBan = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanUid = newUid.trim();
    const cleanIp = newIp.trim();
    const cleanName = newUsername.trim() || cleanUid || cleanIp || 'Banned User';
    const cleanReason = newReason.trim() || 'Topluluk kurallarına aykırı davranış';

    if (!cleanUid && !cleanIp) {
      setFormError('Lütfen yasaklamak için en az bir UID veya IP adresi girin.');
      return;
    }

    if (cleanName.toLowerCase() === 'admin' || cleanUid === 'user_admin') {
      setFormError('Admin hesabı yasaklanamaz.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onBanUser({
        uid: cleanUid || undefined,
        ip: cleanIp || undefined,
        username: cleanName,
        reason: cleanReason
      });

      setNewUid('');
      setNewIp('');
      setNewUsername('');
      setNewReason('Topluluk kurallarını ihlal (Troll / Rahatsızlık)');
      setShowAddModal(false);
    } catch (err: any) {
      setFormError(err?.message || 'Yasaklama işlemi gerçekleştirilemedi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnban = async (record: BannedRecord) => {
    try {
      await onUnbanUser({
        banId: record.id,
        uid: record.uid,
        ip: record.ip
      });
      setConfirmUnbanId(null);
    } catch (err) {
      console.error(err);
    }
  };

  const totalBans = bannedRecords.length;
  const ipBansCount = bannedRecords.filter((b) => !!b.ip).length;
  const uidBansCount = bannedRecords.filter((b) => !!b.uid).length;

  return (
    <div className="space-y-4">
      {/* Top Banner & Stats */}
      <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
            <Ban className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white tracking-tight flex items-center gap-2">
              <span>Topluluk Yasak Yönetimi (Ban Manager)</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/30">
                {totalBans} Kayıt
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Kalıcı UID ve IP adresi yasaklarını görüntüleyin, filtreleyin veya tek tıkla kaldırın.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError('');
            setShowAddModal(true);
          }}
          className="h-[34px] px-3.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition flex items-center gap-1.5 shadow-lg shadow-rose-950/40 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Manuel Yasak Ekle</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-2.5">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Kullanıcı adı, UID, IP adresi veya sebep ara..."
            className="w-full h-[36px] pl-9 pr-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-slate-700"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`flex-1 sm:flex-initial h-[28px] px-3 rounded-lg text-xs font-medium transition cursor-pointer ${
              filterType === 'all'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Tümü ({totalBans})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('uid')}
            className={`flex-1 sm:flex-initial h-[28px] px-3 rounded-lg text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1 ${
              filterType === 'uid'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <User className="w-3 h-3 text-blue-400" />
            <span>UID ({uidBansCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterType('ip')}
            className={`flex-1 sm:flex-initial h-[28px] px-3 rounded-lg text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1 ${
              filterType === 'ip'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Globe className="w-3 h-3 text-amber-400" />
            <span>IP ({ipBansCount})</span>
          </button>
        </div>
      </div>

      {/* Bans Table / List */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
        {filteredBans.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-xs font-medium text-slate-400">
              {searchQuery || filterType !== 'all'
                ? 'Arama kriterine uygun yasaklı kayıt bulunamadı.'
                : 'Şu anda sistemde aktif bir yasaklama bulunmuyor.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filteredBans.map((record) => (
              <div
                key={record.id}
                className="p-3.5 sm:p-4 hover:bg-slate-900/40 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                {/* Left: User info & IDs */}
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white truncate text-sm">
                      {record.username}
                    </span>

                    {record.uid && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono text-[11px]">
                        <User className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[140px]">{record.uid}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(record.uid!, `uid-${record.id}`)}
                          className="hover:text-white p-0.5 transition cursor-pointer"
                          title="UID Kopyala"
                        >
                          {copiedId === `uid-${record.id}` ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </span>
                    )}

                    {record.ip && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono text-[11px]">
                        <Globe className="w-3 h-3 shrink-0" />
                        <span>{record.ip}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(record.ip!, `ip-${record.id}`)}
                          className="hover:text-white p-0.5 transition cursor-pointer"
                          title="IP Kopyala"
                        >
                          {copiedId === `ip-${record.id}` ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </span>
                    )}
                  </div>

                  {/* Reason & Meta */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-400 text-[11px]">
                    <span className="text-slate-300 italic">"{record.reason}"</span>
                    <span className="text-slate-600">•</span>
                    <span>Yasaklayan: <strong className="text-slate-300">{record.bannedBy}</strong></span>
                    <span className="text-slate-600">•</span>
                    <span className="flex items-center gap-1 font-mono text-slate-500">
                      <Clock className="w-3 h-3" />
                      {new Date(record.bannedAt).toLocaleString('tr-TR', {
                        dateStyle: 'short',
                        timeStyle: 'short'
                      })}
                    </span>
                  </div>
                </div>

                {/* Right: Unban Action */}
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {confirmUnbanId === record.id ? (
                    <div className="flex items-center gap-1.5 animate-in fade-in duration-100">
                      <span className="text-[11px] text-rose-300">Emin misiniz?</span>
                      <button
                        type="button"
                        onClick={() => handleUnban(record)}
                        className="h-[28px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px] transition cursor-pointer"
                      >
                        Evet, Kaldır
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmUnbanId(null)}
                        className="h-[28px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition cursor-pointer"
                      >
                        İptal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmUnbanId(record.id)}
                      className="h-[30px] px-3 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border border-slate-800 hover:border-rose-800/40 transition flex items-center gap-1.5 text-xs cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Yasağı Kaldır</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Manual Ban Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-rose-400">
                <Ban className="w-5 h-5" />
                <h3 className="text-sm font-bold text-white">Yeni Manuel Yasaklama</h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBan} className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">Kullanıcı UID (İsteğe Bağlı)</label>
                <input
                  type="text"
                  value={newUid}
                  onChange={(e) => setNewUid(e.target.value)}
                  placeholder="örn: user_ahmet_4k2a"
                  className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 font-mono focus:outline-none focus:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">IP Adresi (İsteğe Bağlı)</label>
                <input
                  type="text"
                  value={newIp}
                  onChange={(e) => setNewIp(e.target.value)}
                  placeholder="örn: 192.168.1.50"
                  className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 font-mono focus:outline-none focus:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">Görünen Ad / Not (İsteğe Bağlı)</label>
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="örn: Troll_Gamer_99"
                  className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">Yasaklama Sebebi</label>
                <input
                  type="text"
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  placeholder="Topluluk huzurunu bozma / troll"
                  required
                  className="w-full h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-slate-700"
                />
              </div>

              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                  {formError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="h-[34px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium transition cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-[34px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Kaydediliyor...' : 'Yasakla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
