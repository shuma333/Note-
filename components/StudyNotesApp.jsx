// components/StudyNotesApp.jsx
import React, { useState, useEffect } from 'react';
import { Plus, Search, User, Calendar, Eye, EyeOff, Check, BookOpen, FileText, Users, LogOut, UserPlus } from 'lucide-react';
import { 
  supabase, 
  fetchUserNotes, 
  createNote, 
  markNoteAsRead, 
  fetchUserGroups,
  createGroup,
  joinGroupByInviteCode,
  subscribeToNotes 
} from '../lib/supabase';

const StudyNotesApp = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState([]);
  const [groups, setGroups] = useState([]);
  const [currentGroup, setCurrentGroup] = useState(null);
  const [newNote, setNewNote] = useState({ title: '', content: '', subject: '' });
  const [showAddNote, setShowAddNote] = useState(false);
  const [showGroupInvite, setShowGroupInvite] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [newGroupData, setNewGroupData] = useState({ name: '', description: '' });
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [authMode, setAuthMode] = useState('signin');
  const [authForm, setAuthForm] = useState({ email: '', password: '' });
  const [authError, setAuthError] = useState('');

  // 認証状態の監視
  useEffect(() => {
    checkUser();
    
    if (!supabase) {
      setLoading(false);
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription?.unsubscribe();
  }, []);

  const checkUser = async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);
    } catch (error) {
      console.error('Error:', error);
    } finally {
      setLoading(false);
    }
  };

  // ユーザーのグループ取得
  useEffect(() => {
    if (user && supabase) {
      loadUserGroups();
    }
  }, [user]);

  const loadUserGroups = async () => {
    const userGroups = await fetchUserGroups(user.id);
    setGroups(userGroups);
    if (userGroups.length > 0) {
      setCurrentGroup(userGroups[0]);
    }
  };

  // ノート取得とリアルタイム監視
  useEffect(() => {
    if (user && currentGroup && supabase) {
      loadNotes();
      const unsubscribe = subscribeToNotes(currentGroup.id, handleRealtimeUpdate);
      return unsubscribe;
    }
  }, [user, currentGroup]);

  const loadNotes = async () => {
    if (!currentGroup) return;
    const userNotes = await fetchUserNotes(currentGroup.id);
    setNotes(userNotes);
  };

  const handleRealtimeUpdate = (payload) => {
    console.log('Real-time update:', payload);
    if (payload.eventType === 'INSERT') {
      loadNotes(); // 再読み込み
    }
  };

  // 認証処理
  const handleAuth = async (e) => {
    e.preventDefault();
    if (!supabase) {
      alert('Supabaseが設定されていません。.env.localファイルを確認してください。');
      return;
    }

    try {
      setAuthError('');
      let result;
      
      if (authMode === 'signup') {
        result = await supabase.auth.signUp(authForm);
        if (!result.error) {
          alert('アカウントが作成されました！確認メールをチェックしてください。');
        }
      } else {
        result = await supabase.auth.signInWithPassword(authForm);
      }

      if (result.error) throw result.error;
      setUser(result.data.user);
    } catch (error) {
      console.error('Auth error:', error);
      setAuthError(error.message || '認証エラーが発生しました');
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    
    try {
      await supabase.auth.signOut();
      setUser(null);
      setNotes([]);
      setGroups([]);
      setCurrentGroup(null);
    } catch (error) {
      console.error('Sign out error:', error);
    }
  };

  // ノート作成
  const handleAddNote = async () => {
    if (!newNote.title || !newNote.content || !currentGroup) return;

    try {
      const noteData = {
        title: newNote.title,
        content: newNote.content,
        subject: newNote.subject,
        author_id: user.id,
        group_id: currentGroup.id
      };

      const createdNote = await createNote(noteData);
      setNotes(prev => [{ ...createdNote, read_by: [user.id] }, ...prev]);
      setNewNote({ title: '', content: '', subject: '' });
      setShowAddNote(false);
    } catch (error) {
      console.error('Error adding note:', error);
      alert('ノートの作成に失敗しました');
    }
  };

  // 既読マーク
  const handleMarkAsRead = async (noteId) => {
    try {
      await markNoteAsRead(noteId, user.id);
      setNotes(prev => prev.map(note => 
        note.id === noteId 
          ? { ...note, read_by: [...(note.read_by || []), user.id] }
          : note
      ));
    } catch (error) {
      console.error('Error marking as read:', error);
    }
  };

  // グループ作成
  const handleCreateGroup = async () => {
    if (!newGroupData.name.trim()) return;

    try {
      const group = await createGroup(newGroupData.name, newGroupData.description, user.id);
      setGroups(prev => [...prev, group]);
      setCurrentGroup(group);
      setNewGroupData({ name: '', description: '' });
      setShowCreateGroup(false);
      alert(`グループ "${group.name}" を作成しました！招待コード: ${group.invite_code}`);
    } catch (error) {
      console.error('Error creating group:', error);
      alert('グループの作成に失敗しました');
    }
  };

  // グループ参加
  const handleJoinGroup = async () => {
    if (!inviteCode.trim()) return;

    try {
      const group = await joinGroupByInviteCode(inviteCode, user.id);
      await loadUserGroups();
      setCurrentGroup(group);
      setInviteCode('');
      setShowGroupInvite(false);
      alert(`グループ "${group.name}" に参加しました！`);
    } catch (error) {
      console.error('Error joining group:', error);
      alert(error.message || '招待コードが無効です');
    }
  };

  // ユーティリティ関数
  const getFilteredNotes = () => {
    let filtered = notes;
    
    switch (filter) {
      case 'read':
        filtered = filtered.filter(note => note.read_by?.includes(user?.id));
        break;
      case 'unread':
        filtered = filtered.filter(note => !note.read_by?.includes(user?.id) && note.author_id !== user?.id);
        break;
      case 'mine':
        filtered = filtered.filter(note => note.author_id === user?.id);
        break;
    }

    if (searchTerm) {
      filtered = filtered.filter(note => 
        note.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        note.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
        note.subject?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    return filtered;
  };

  const formatDate = (date) => {
    const now = new Date();
    const noteDate = new Date(date);
    const diffInHours = (now - noteDate) / (1000 * 60 * 60);
    
    if (diffInHours < 1) {
      return '今';
    } else if (diffInHours < 24) {
      return `${Math.floor(diffInHours)}時間前`;
    } else if (diffInHours < 24 * 7) {
      return `${Math.floor(diffInHours / 24)}日前`;
    } else {
      return noteDate.toLocaleDateString('ja-JP');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4 animate-pulse">
            <BookOpen className="text-blue-600" size={24} />
          </div>
          <p className="text-gray-500">読み込み中...</p>
        </div>
      </div>
    );
  }

  // Supabase未設定の場合
  if (!supabase) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md">
          <div className="text-center mb-6">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <BookOpen className="text-red-600" size={24} />
            </div>
            <h1 className="text-2xl font-bold text-gray-800 mb-2">設定エラー</h1>
          </div>
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
            <p className="text-sm text-yellow-800 mb-2">
              <strong>Supabaseの環境変数が設定されていません。</strong>
            </p>
            <p className="text-xs text-yellow-700">
              .env.localファイルに以下を設定してください：
            </p>
            <pre className="mt-2 p-2 bg-gray-800 text-green-400 text-xs rounded overflow-x-auto">
{`NEXT_PUBLIC_SUPABASE_URL=your_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_key`}
            </pre>
          </div>
          <p className="text-sm text-gray-600">
            設定後、サーバーを再起動してください。
          </p>
        </div>
      </div>
    );
  }

  // 未認証時のログイン画面
  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 w-full max-w-md">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <BookOpen className="text-white" size={24} />
            </div>
            <h1 className="text-2xl font-bold text-gray-800 mb-2">Study Notes</h1>
            <p className="text-gray-600">友達と一緒に学習記録を共有しよう</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            {authError && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                <p className="text-red-600 text-sm">{authError}</p>
              </div>
            )}
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                メールアドレス
              </label>
              <input
                type="email"
                value={authForm.email}
                onChange={(e) => setAuthForm({...authForm, email: e.target.value})}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                パスワード
              </label>
              <input
                type="password"
                value={authForm.password}
                onChange={(e) => setAuthForm({...authForm, password: e.target.value})}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium"
            >
              {authMode === 'signup' ? 'アカウント作成' : 'ログイン'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <button
              onClick={() => {
                setAuthMode(authMode === 'signup' ? 'signin' : 'signup');
                setAuthError('');
              }}
              className="text-blue-600 hover:text-blue-700 text-sm"
            >
              {authMode === 'signup' 
                ? 'すでにアカウントをお持ちですか？ログイン' 
                : 'アカウントをお持ちでない方はこちら'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const filteredNotes = getFilteredNotes();

  return (
    <div className="min-h-screen bg-white">
      {/* サイドバー */}
      <div className="fixed left-0 top-0 w-64 h-full bg-gray-50 border-r border-gray-200 p-4 overflow-y-auto">
        <div className="flex items-center space-x-2 mb-8">
          <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center">
            <BookOpen className="text-white" size={18} />
          </div>
          <h1 className="text-lg font-semibold text-gray-800">Study Notes</h1>
        </div>

        {/* ユーザー情報 */}
        <div className="mb-6 p-3 bg-white rounded-lg border border-gray-200">
          <div className="flex items-center space-x-3 mb-3">
            <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center text-white text-sm">
              {(user.email)[0].toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">
                {user.email.split('@')[0]}
              </p>
              <p className="text-xs text-gray-500 truncate">{user.email}</p>
            </div>
          </div>
          <div className="flex space-x-2">
            <button
              onClick={() => setShowGroupInvite(true)}
              className="flex items-center space-x-1 text-xs text-blue-600 hover:text-blue-700 transition-colors"
            >
              <UserPlus size={12} />
              <span>参加</span>
            </button>
            <button
              onClick={() => setShowCreateGroup(true)}
              className="flex items-center space-x-1 text-xs text-green-600 hover:text-green-700 transition-colors"
            >
              <Plus size={12} />
              <span>作成</span>
            </button>
            <button
              onClick={handleSignOut}
              className="flex items-center space-x-1 text-xs text-gray-600 hover:text-gray-800 transition-colors ml-auto"
            >
              <LogOut size={12} />
              <span>ログアウト</span>
            </button>
          </div>
        </div>

        {/* 現在のグループ */}
        {currentGroup && (
          <div className="mb-6 p-3 bg-blue-50 rounded-lg border border-blue-200">
            <div className="flex items-center space-x-2 mb-2">
              <Users size={16} className="text-blue-600" />
              <span className="text-sm font-medium text-blue-800">{currentGroup.name}</span>
            </div>
            <p className="text-xs text-blue-600 mb-1">招待コード: <strong>{currentGroup.invite_code}</strong></p>
          </div>
        )}

        {/* フィルター */}
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">表示</h3>
          {[
            { key: 'all', label: 'すべて', icon: FileText },
            { key: 'unread', label: '未読', icon: EyeOff },
            { key: 'read', label: '既読', icon: Eye },
            { key: 'mine', label: 'マイノート', icon: User }
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                filter === key
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon size={16} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* グループ作成モーダル */}
      {showCreateGroup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-semibold text-gray-800 mb-4">新しいグループを作成</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  グループ名
                </label>
                <input
                  type="text"
                  value={newGroupData.name}
                  onChange={(e) => setNewGroupData({...newGroupData, name: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="勉強グループ"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  説明（任意）
                </label>
                <textarea
                  value={newGroupData.description}
                  onChange={(e) => setNewGroupData({...newGroupData, description: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  rows={3}
                  placeholder="一緒に頑張ろう！"
                />
              </div>
              <div className="flex space-x-2">
                <button
                  onClick={() => setShowCreateGroup(false)}
                  className="flex-1 px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  キャンセル
                </button>
                <button
                  onClick={handleCreateGroup}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  作成
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* グループ参加モーダル */}
      {showGroupInvite && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-semibold text-gray-800 mb-4">グループに参加</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  招待コード
                </label>
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="STUDY2024"
                />
              </div>
              <div className="flex space-x-2">
                <button
                  onClick={() => setShowGroupInvite(false)}
                  className="flex-1 px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  キャンセル
                </button>
                <button
                  onClick={handleJoinGroup}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  参加
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* メインコンテンツ */}
      <div className="ml-64 p-6">
        {currentGroup ? (
          <>
            {/* ヘッダー */}
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-2xl font-semibold text-gray-800 mb-1">
                  {filter === 'all' && 'すべてのノート'}
                  {filter === 'unread' && '未読のノート'}
                  {filter === 'read' && '既読のノート'}
                  {filter === 'mine' && 'マイノート'}
                </h2>
                <p className="text-gray-500 text-sm">{filteredNotes.length}件のノート</p>
              </div>
              <button
                onClick={() => setShowAddNote(!showAddNote)}
                className="flex items-center space-x-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Plus size={18} />
                <span>新規ノート</span>
              </button>
            </div>

            {/* 検索バー */}
            <div className="relative mb-6">
              <Search className="absolute left-3 top-3 text-gray-400" size={18} />
              <input
                type="text"
                placeholder="ノートを検索..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-3 bg-gray-50 border-0 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 transition-all"
              />
            </div>

            {/* ノート追加フォーム */}
            {showAddNote && (
              <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6 shadow-sm">
                <div className="space-y-4">
                  <div className="flex items-center space-x-4">
                    <input
                      type="text"
                      placeholder="ノートタイトル"
                      value={newNote.title}
                      onChange={(e) => setNewNote({ ...newNote, title: e.target.value })}
                      className="flex-1 text-lg font-medium border-0 focus:ring-0 p-0 placeholder-gray-400"
                    />
                    <input
                      type="text"
                      placeholder="科目"
                      value={newNote.subject}
                      onChange={(e) => setNewNote({ ...newNote, subject: e.target.value })}
                      className="w-32 px-3 py-1 bg-gray-100 border-0 rounded-md text-sm focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <textarea
                    placeholder="ノートの内容を入力してください..."
                    value={newNote.content}
                    onChange={(e) => setNewNote({ ...newNote, content: e.target.value })}
                    rows={15}
                    className="w-full border-0 focus:ring-0 resize-none text-gray-700 placeholder-gray-400 font-mono text-sm leading-relaxed"
                  />
                  <div className="flex justify-end space-x-2 pt-4 border-t border-gray-100">
                    <button
                      onClick={() => setShowAddNote(false)}
                      className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                    >
                      キャンセル
                    </button>
                    <button
                      onClick={handleAddNote}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                      disabled={!newNote.title || !newNote.content}
                    >
                      保存
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ノート一覧 */}
            <div className="space-y-4">
              {filteredNotes.map(note => {
                const isRead = note.read_by?.includes(user?.id);
                const readCount = note.read_by?.length || 0;
                const isAuthor = note.author_id === user?.id;
                
                return (
                  <div
                    key={note.id}
                    className={`group bg-white hover:bg-gray-50 border rounded-lg p-6 transition-all ${
                      !isRead && !isAuthor ? 'bg-blue-50 border-blue-200' : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <div className="flex items-center space-x-3 mb-2">
                          <h3 className="text-lg font-semibold text-gray-800">
                            {note.title}
                          </h3>
                          {note.subject && (
                            <span className="px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">
                              {note.subject}
                            </span>
                          )}
                          {!isRead && !isAuthor && (
                            <span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded-full">
                              未読
                            </span>
                          )}
                          {isAuthor && (
                            <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded-full">
                              自分
                            </span>
                          )}
                        </div>
                        <div className="flex items-center space-x-4 text-sm text-gray-600 mb-4">
                          <div className="flex items-center space-x-1">
                            <User size={14} />
                            <span>{note.author?.name || note.author?.email?.split('@')[0] || 'ユーザー'}</span>
                          </div>
                          <div className="flex items-center space-x-1">
                            <Calendar size={14} />
                            <span>{formatDate(note.created_at)}</span>
                          </div>
                          <div className="flex items-center space-x-1">
                            <Eye size={14} />
                            <span>{readCount}人が既読</span>
                          </div>
                        </div>
                      </div>
                      {!isRead && !isAuthor && (
                        <button
                          onClick={() => handleMarkAsRead(note.id)}
                          className="flex items-center space-x-1 bg-green-100 text-green-700 px-3 py-1 rounded-full text-sm hover:bg-green-200 transition-colors"
                        >
                          <Check size={14} />
                          <span>既読</span>
                        </button>
                      )}
                    </div>
                    
                    <div className="bg-gray-50 rounded-lg p-4">
                      <pre className="whitespace-pre-wrap text-gray-700 text-sm leading-relaxed font-sans">
                        {note.content.length > 500 
                          ? `${note.content.substring(0, 500)}...` 
                          : note.content}
                      </pre>
                    </div>
                    
                    <div className="mt-4 text-xs text-gray-500">
                      {note.content.length} 文字
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 空状態 */}
            {filteredNotes.length === 0 && (
              <div className="text-center py-16">
                <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-6">
                  <FileText className="text-gray-400" size={32} />
                </div>
                <h3 className="text-xl font-medium text-gray-800 mb-2">
                  {searchTerm ? '検索結果が見つかりません' : 
                   filter === 'unread' ? '未読のノートはありません' :
                   filter === 'read' ? '既読のノートはありません' :
                   filter === 'mine' ? 'あなたが作成したノートはありません' :
                   'ノートがまだありません'}
                </h3>
                <p className="text-gray-500 mb-6">
                  {searchTerm ? '別のキーワードで検索してみてください' : 
                   '最初のノートを作成して、友達と勉強内容を共有してみましょう！'}
                </p>
                {!searchTerm && filter === 'all' && (
                  <button
                    onClick={() => setShowAddNote(true)}
                    className="inline-flex items-center space-x-2 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    <Plus size={18} />
                    <span>最初のノートを作成</span>
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-16">
            <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <Users className="text-gray-400" size={32} />
            </div>
            <h3 className="text-xl font-medium text-gray-800 mb-2">
              グループに参加しましょう
            </h3>
            <p className="text-gray-500 mb-6">
              友達から招待コードをもらって参加するか、<br />
              新しいグループを作成してみましょう。
            </p>
            <div className="flex justify-center space-x-4">
              <button
                onClick={() => setShowGroupInvite(true)}
                className="inline-flex items-center space-x-2 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
              >
                <UserPlus size={18} />
                <span>グループに参加</span>
              </button>
              <button
                onClick={() => setShowCreateGroup(true)}
                className="inline-flex items-center space-x-2 bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 transition-colors"
              >
                <Plus size={18} />
                <span>グループを作成</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StudyNotesApp;