'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/api';
import { faNumber } from '@/lib/format';
import OperatorFormModal from '@/components/OperatorFormModal';
import { Card, Loader } from '@/components/ui';

export default function OperatorsPage() {
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/users', { q: query || undefined, page: 1, limit: 100 });
      setItems(response.items || []);
    } catch (requestError) {
      setError(requestError.message || 'دریافت فهرست کاربران انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, query]);

  useEffect(() => { load(); }, [load]);

  const toggleActive = async (item) => {
    try {
      const response = await api.patch(`/users/${item.id}`, { isActive: !item.isActive });
      toast.success(response.message || 'وضعیت حساب به‌روز شد.');
      load();
    } catch (requestError) { toast.error(requestError.message); }
  };

  const remove = async (item) => {
    if (item.id === user?.id || !window.confirm(`حساب ${item.fullName} حذف شود؟`)) return;
    try {
      const response = await api.delete(`/users/${item.id}`);
      toast.success(response.message || 'حساب حذف شد.');
      load();
    } catch (requestError) { toast.error(requestError.message); }
  };

  if (!isAdmin) return null;
  return (
    <>
      <header className="page-header">
        <div><h1 className="page-title">مدیران و اپراتورها</h1><p className="page-description">مدیر حساب را با نام، شماره تماس و نقش می‌سازد؛ ورود اپراتور فقط با کد پیامکی همان شماره انجام می‌شود.</p></div>
        <button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setFormOpen(true); }}>ساخت کاربر</button>
      </header>
      <Card title="حساب‌های پنل" hint="شماره تماس هر حساب باید یکتا و در دسترس همان کاربر باشد.">
        <div className="toolbar"><input className="search-input" aria-label="جست‌وجوی کاربر" placeholder="نام یا شماره تماس" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        {error ? <p className="banner error" role="alert">{error}</p> : null}
        {loading ? <Loader /> : items.length ? (
          <div className="table-wrap"><table className="data"><thead><tr><th>کاربر</th><th>شماره تماس</th><th>نقش</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
            {items.map((item) => <tr key={item.id}>
              <td><strong>{item.fullName}</strong><small className="table-subtitle">شناسه {faNumber(item.id)}</small></td>
              <td dir="ltr">{item.phone || 'ثبت نشده'}</td>
              <td>{item.role === 'admin' ? 'مدیر' : 'اپراتور'}</td>
              <td>{item.isActive ? 'فعال' : 'غیرفعال'}</td>
              <td><div className="table-actions"><button className="btn btn-outline btn-sm" type="button" onClick={() => { setEditing(item); setFormOpen(true); }}>ویرایش</button><button className="btn btn-outline btn-sm" type="button" disabled={item.id === user?.id} onClick={() => toggleActive(item)}>{item.isActive ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button>{item.id !== user?.id ? <button className="btn btn-danger btn-sm" type="button" onClick={() => remove(item)}>حذف</button> : null}</div></td>
            </tr>)}
          </tbody></table></div>
        ) : <p className="empty-state">کاربری پیدا نشد.</p>}
      </Card>
      <OperatorFormModal open={formOpen} initial={editing} onClose={() => setFormOpen(false)} onSaved={load} />
    </>
  );
}
