// lib/supabase.js
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// 環境変数が設定されているかチェック
if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase環境変数が設定されていません。デモモードで動作します。');
}

export const supabase = supabaseUrl && supabaseAnonKey 
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

// ユーザーのノート取得
export const fetchUserNotes = async (groupId) => {
  if (!supabase) return [];
  
  try {
    const { data: notes, error } = await supabase
      .from('notes')
      .select(`
        *,
        author:profiles!notes_author_id_fkey(name, email),
        reads:note_reads(user_id)
      `)
      .eq('group_id', groupId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    
    // read_by配列に変換
    return notes.map(note => ({
      ...note,
      read_by: note.reads?.map(r => r.user_id) || []
    }));
  } catch (error) {
    console.error('Error fetching notes:', error);
    return [];
  }
};

// ノート作成
export const createNote = async (noteData) => {
  if (!supabase) throw new Error('Supabase not configured');
  
  try {
    const { data, error } = await supabase
      .from('notes')
      .insert([noteData])
      .select(`
        *,
        author:profiles!notes_author_id_fkey(name, email)
      `)
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error('Error creating note:', error);
    throw error;
  }
};

// 既読マーク
export const markNoteAsRead = async (noteId, userId) => {
  if (!supabase) return;
  
  try {
    const { error } = await supabase
      .from('note_reads')
      .upsert([{ note_id: noteId, user_id: userId }]);

    if (error && error.code !== '23505') throw error;
  } catch (error) {
    console.error('Error marking note as read:', error);
  }
};

// グループ取得
export const fetchUserGroups = async (userId) => {
  if (!supabase) return [];
  
  try {
    const { data, error } = await supabase
      .from('group_members')
      .select(`
        group:groups(*)
      `)
      .eq('user_id', userId);

    if (error) throw error;
    return data?.map(item => item.group) || [];
  } catch (error) {
    console.error('Error fetching groups:', error);
    return [];
  }
};

// グループ作成
export const createGroup = async (name, description, userId) => {
  if (!supabase) throw new Error('Supabase not configured');
  
  try {
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .insert([{ 
        name, 
        description,
        created_by: userId 
      }])
      .select()
      .single();

    if (groupError) throw groupError;

    // 作成者をオーナーとして追加
    const { error: memberError } = await supabase
      .from('group_members')
      .insert([{
        group_id: group.id,
        user_id: userId,
        role: 'owner'
      }]);

    if (memberError) throw memberError;
    return group;
  } catch (error) {
    console.error('Error creating group:', error);
    throw error;
  }
};

// 招待コードでグループ参加
export const joinGroupByInviteCode = async (inviteCode, userId) => {
  if (!supabase) throw new Error('Supabase not configured');
  
  try {
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .select('id, name')
      .eq('invite_code', inviteCode.toUpperCase())
      .single();

    if (groupError) throw new Error('無効な招待コードです');

    const { error: joinError } = await supabase
      .from('group_members')
      .insert([{
        group_id: group.id,
        user_id: userId,
        role: 'member'
      }]);

    if (joinError && joinError.code === '23505') {
      throw new Error('すでにこのグループのメンバーです');
    }
    if (joinError) throw joinError;

    return group;
  } catch (error) {
    console.error('Error joining group:', error);
    throw error;
  }
};

// リアルタイム監視
export const subscribeToNotes = (groupId, callback) => {
  if (!supabase) return () => {};
  
  const channel = supabase
    .channel('notes-changes')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notes',
        filter: `group_id=eq.${groupId}`
      },
      callback
    )
    .subscribe();

  return () => supabase.removeChannel(channel);
};
