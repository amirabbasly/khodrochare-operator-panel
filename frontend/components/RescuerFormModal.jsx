'use client';

import { useEffect, useState } from 'react';
import WorkingHours from './WorkingHours';
import { api } from '@/lib/api';
import { WORK_TYPES } from '@/lib/constants';
import { normalizePhoneInput } from '@/lib/format';
import { Field, Modal } from '@/components/ui';
import { useToast } from '@/components/ToastProvider';
import RescuerCoverageMap from './RescuerCoverageMap';

const emptyForm = {
  workingHours: null,
  firstName: '',
  lastName: '',
  phone: '',
  vehicle: '',
  plate: '',
  zoneName: '',
  cityName: '',
  activityLatitude: null,
  activityLongitude: null,
  activityRadiusKm: 60,
  workType: 'both',
  isActive: true,
  notes: '',
};

export default function RescuerFormModal({ open, onClose, onSaved, initial = null }) {
  const toast = useToast();
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationOptions, setLocationOptions] = useState([]);
  const [locationError, setLocationError] = useState('');
  const [alertError, setAlertError] = useState('');
  const [activeTab, setActiveTab] = useState('main');

  const isEdit = Boolean(initial?.id);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError('');
    setLocationError('');
    setLocationOptions([]);
    setAlertError('');
    setActiveTab('main');
    if (initial) {
      setForm({
        workingHours: initial.workingHours || null,
        firstName: initial.firstName || '',
        lastName: initial.lastName || '',
        phone: initial.phone || '',
        vehicle: initial.vehicle || '',
        plate: initial.plate || '',
        zoneName: initial.zoneName || '',
        cityName: initial.cityName || '',
        activityLatitude: initial.activityLatitude ?? null,
        activityLongitude: initial.activityLongitude ?? null,
        activityRadiusKm: initial.activityRadiusKm ?? 60,
        workType: initial.workType || 'both',
        isActive: initial.isActive !== false,
        notes: initial.notes || '',
      });
      setLocationQuery([initial.cityName, initial.zoneName].filter(Boolean).join('، '));
    } else {
      setForm(emptyForm);
      setLocationQuery('');
    }
  }, [open, initial]);

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
    setFormError('');
    setAlertError('');
  };

  async function searchActivityLocation() {
    const query = locationQuery.trim();
    if (query.length < 3) {
      setLocationError('نام شهر یا محدوده را با حداقل سه حرف وارد کنید.');
      return;
    }
    setLocationBusy(true);
    setLocationError('');
    setLocationOptions([]);
    try {
      const result = await api.get('/rescuers/search-location', { q: query });
      const items = Array.isArray(result) ? result : result.items || [];
      setLocationOptions(items);
      if (!items.length) setLocationError('محدوده‌ای پیدا نشد؛ نام شهر را هم به جست‌وجو اضافه کنید.');
    } catch (error) {
      setLocationError(error.message || 'جست‌وجوی محدوده انجام نشد. اتصال پنل را بررسی کنید.');
    } finally {
      setLocationBusy(false);
    }
  }

  function selectActivityLocation(place) {
    const cityName = place.city || '';
    const zoneName = place.district || place.street || place.area || '';
    setForm((current) => ({
      ...current,
      cityName,
      zoneName,
      activityLatitude: place.latitude == null ? null : Number(place.latitude),
      activityLongitude: place.longitude == null ? null : Number(place.longitude),
    }));
    setFieldErrors((current) => ({ ...current, cityName: undefined, zoneName: undefined }));
    setLocationQuery(place.label || [cityName, zoneName].filter(Boolean).join('، '));
    setLocationOptions([]);
    setLocationError('');
    setFormError('');
  }

  async function selectMapPoint(point) {
    setForm((current) => ({ ...current, activityLatitude: point.latitude, activityLongitude: point.longitude }));
    setLocationBusy(true);
    setLocationError('');
    try {
      const place = await api.post('/rescuers/resolve-location', point);
      if (place.city) {
        setForm((current) => ({ ...current, cityName: place.city, zoneName: place.district || place.street || current.zoneName, activityLatitude: point.latitude, activityLongitude: point.longitude }));
        setLocationQuery([place.city, place.district || place.street].filter(Boolean).join('، '));
        setFieldErrors((current) => ({ ...current, cityName: undefined, zoneName: undefined }));
      } else {
        setLocationError('نقطه روی نقشه انتخاب شد؛ برای تشخیص شهر، ابتدا نام شهر یا محله را جست‌وجو و نتیجه را انتخاب کنید.');
      }
    } catch (error) {
      setLocationError(`${error.message || 'موقعیت روی نقشه ثبت شد.'} نقطه ذخیره شد؛ اگر شهر تشخیص داده نشد، نام محله را جست‌وجو و انتخاب کنید.`);
    } finally {
      setLocationBusy(false);
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setFormError('');
    setFieldErrors({});
    setAlertError('');

    const errors = {};
    if (!form.firstName.trim()) errors.firstName = 'نام امدادگر را وارد کنید.';
    if (!form.lastName.trim()) errors.lastName = 'نام خانوادگی امدادگر را وارد کنید.';
    if (!form.vehicle.trim()) errors.vehicle = 'خودروی امدادگر را وارد کنید.';
    if (!form.plate.trim()) errors.plate = 'پلاک خودرو را وارد کنید.';
    if (!form.cityName.trim()) errors.cityName = 'شهر محل فعالیت را از نتایج جست‌وجو انتخاب کنید.';
    if (!form.zoneName.trim()) errors.zoneName = 'محدودهٔ فعالیت را از نتایج جست‌وجو انتخاب کنید.';
    if (form.phone && !/^0\d{10}$/.test(normalizePhoneInput(form.phone))) errors.phone = 'شماره تماس باید ۱۱ رقم و با ۰۹ شروع شود.';
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      const errorList = Object.values(errors).join('، ');
      setActiveTab(Object.keys(errors).some(key => ['phone','workingHours','notes'].includes(key)) ? 'optional' : 'main');
      setFormError('ثبت انجام نشد؛ موارد مشخص‌شده را کامل کنید.');
      setAlertError(errorList);
      return;
    }

    setSaving(true);
    const payload = {
      workingHours: form.workingHours,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      phone: form.phone ? normalizePhoneInput(form.phone) : null,
      vehicle: form.vehicle.trim(),
      plate: form.plate.trim(),
      zoneName: form.zoneName.trim(),
      cityName: form.cityName.trim(),
      activityLatitude: form.activityLatitude,
      activityLongitude: form.activityLongitude,
      activityRadiusKm: form.activityRadiusKm,
      workType: form.workType,
      isActive: form.isActive,
      notes: form.notes.trim() || null,
    };

    try {
      const response = isEdit
        ? await api.patch(`/rescuers/${initial.id}`, payload)
        : await api.post('/rescuers', payload);
      toast.success(response.message || 'اطلاعات امدادگر ذخیره شد.');
      onSaved?.(response.item);
      onClose?.();
    } catch (error) {
      const details = Array.isArray(error.details) ? error.details : [];
      const mapped = {};
      details.forEach((detail) => {
        if (detail.field) mapped[detail.field] = detail.message;
      });
      setFieldErrors(mapped);
      setActiveTab(Object.keys(mapped).some(key => ['phone','workingHours','notes'].includes(key)) ? 'optional' : 'main');
      setFormError(error.message || 'ثبت امدادگر انجام نشد. دوباره تلاش کنید.');
      setAlertError(error.message || 'ثبت امدادگر انجام نشد. دوباره تلاش کنید.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={isEdit ? `ویرایش امدادگر #${initial?.id}` : 'ثبت امدادگر جدید'}
      subtitle="اطلاعات خودرو، محدودهٔ فعالیت و نوع خدمات امدادگر"
      onClose={onClose}
      footer={(
        <>
          {formError ? <span className="modal-note" role="alert" style={{ color: 'var(--danger)', flex: '1 1 100%' }}>{formError}</span> : null}
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>انصراف</button>
          <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={saving}>
            {saving ? <span className="spinner light" /> : null}
            {saving ? 'در حال ثبت…' : isEdit ? 'ذخیره تغییرات' : 'ثبت امدادگر'}
          </button>
        </>
      )}
    >
      <form id="rescuer-form" onSubmit={handleSubmit} noValidate>
        <div className="form-tabs" role="tablist" aria-label="بخش‌های ثبت امدادگر">
          {[['main','اطلاعات اصلی'],['optional','اطلاعات اختیاری']].map(([id,label])=><button key={id} type="button" role="tab" id={`rescuer-tab-${id}`} aria-selected={activeTab===id} aria-controls={`rescuer-panel-${id}`} className={`form-tab ${activeTab===id?'active':''}`} onClick={()=>setActiveTab(id)}>{label}</button>)}
        </div>
        {activeTab==='main'&&<div role="tabpanel" id="rescuer-panel-main" aria-labelledby="rescuer-tab-main" className="form-grid form-tab-panel">
        <Field label="نام" error={fieldErrors.firstName}>
          <input type="text" value={form.firstName} onChange={(event) => update('firstName', event.target.value)} placeholder="مثلاً امیر" />
        </Field>
        <Field label="نام خانوادگی" error={fieldErrors.lastName}>
          <input type="text" value={form.lastName} onChange={(event) => update('lastName', event.target.value)} placeholder="مثلاً کریمی" />
        </Field>
        <Field label="خودروی امدادگر" error={fieldErrors.vehicle}>
          <input type="text" value={form.vehicle} onChange={(event) => update('vehicle', event.target.value)} placeholder="مثلاً نیسان زامیاد" />
        </Field>
        <Field label="پلاک خودرو" error={fieldErrors.plate}>
          <input type="text" value={form.plate} onChange={(event) => update('plate', event.target.value)} placeholder="مثلاً ۱۲ ب ۳۴۵" />
        </Field>
        <Field label="نوع کار امدادگر" error={fieldErrors.workType}>
          <select value={form.workType} onChange={(event) => update('workType', event.target.value)}>
            {WORK_TYPES.map((type) => <option key={type.value} value={type.value}>{type.icon} {type.label}{type.value === 'garage' ? ' (امتیاز ویژه)' : ''}</option>)}
          </select>
        </Field>

        <section className="rescuer-auto-location field full" aria-label="محدوده فعالیت">
          <div>
            <strong>محدودهٔ فعالیت</strong>
            <p>محدوده را با جست‌وجوی نام محله یا انتخاب نقطه روی نقشه مشخص کنید. شهر از محدوده تشخیص داده می‌شود و شعاع پوشش تا ۶۰ کیلومتر قابل تنظیم است.</p>
          </div>
          <div className="location-search-row">
            <input
              type="text"
              value={locationQuery}
              placeholder="مثلاً تجریش یا مرزداران، تهران"
              onChange={(event) => {
                setLocationQuery(event.target.value);
                setLocationOptions([]);
                setLocationError('');
                setForm((current) => ({ ...current, cityName: '', zoneName: '', activityLatitude: null, activityLongitude: null }));
              }}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void searchActivityLocation(); } }}
            />
            <button type="button" className="btn btn-outline" onClick={() => void searchActivityLocation()} disabled={locationBusy || saving}>
              {locationBusy ? 'در حال جست‌وجو…' : 'جست‌وجوی محدوده'}
            </button>
          </div>
          {locationError ? <span className="field-error" role="alert">{locationError}</span> : null}
          {locationOptions.length ? (
            <div className="location-options" role="listbox" aria-label="محدوده‌های پیشنهادی">
              {locationOptions.map((place, index) => (
                <button key={place.id || `${place.city}-${place.district}-${index}`} type="button" role="option" className="location-option" onClick={() => selectActivityLocation(place)}>
                  <strong>{place.district || place.street || place.city || 'محدوده'}</strong>
                  <span>{place.label || [place.province, place.city, place.district].filter(Boolean).join('، ')}</span>
                </button>
              ))}
            </div>
          ) : null}
          {form.cityName ? (
            <div className="rescuer-location-result">
              <strong>{form.cityName}{form.zoneName ? ` · ${form.zoneName}` : ''}</strong>
              <small>{form.activityLatitude != null && form.activityLongitude != null ? `موقعیت دقیق ثبت شد: ${Number(form.activityLatitude).toFixed(6)}، ${Number(form.activityLongitude).toFixed(6)}` : 'شهر و محدوده ثبت شد؛ موقعیت دقیق اختیاری است.'}</small>
            </div>
          ) : null}
          {(fieldErrors.cityName || fieldErrors.zoneName) ? <span className="field-error" role="alert">{fieldErrors.cityName || fieldErrors.zoneName}</span> : null}
          <div className="rescuer-radius-control">
            <label htmlFor="rescuer-radius">شعاع محدودهٔ فعالیت: <strong>{form.activityRadiusKm} کیلومتر</strong></label>
            <input id="rescuer-radius" type="range" min="1" max="60" step="1" value={form.activityRadiusKm} onChange={(event) => update('activityRadiusKm', Number(event.target.value))} />
            <div className="rescuer-radius-scale"><span>۱ کیلومتر</span><span>۶۰ کیلومتر</span></div>
          </div>
          <RescuerCoverageMap latitude={form.activityLatitude} longitude={form.activityLongitude} radiusKm={form.activityRadiusKm} onPick={selectMapPoint} />
        </section>

        <div className="field full">
          <label className="checkbox-row">
            <input type="checkbox" checked={form.isActive} onChange={(event) => update('isActive', event.target.checked)} />
            امدادگر فعال است و می‌تواند بار بگیرد
          </label>
        </div>
        </div>}
        {activeTab==='optional'&&<div role="tabpanel" id="rescuer-panel-optional" aria-labelledby="rescuer-tab-optional" className="form-grid form-tab-panel">
          <Field label="شماره تماس امدادگر" error={fieldErrors.phone} hint="برای تماس و هماهنگی؛ وارد کردن شماره اختیاری است.">
            <input type="tel" dir="ltr" value={form.phone} onChange={(event) => update('phone', normalizePhoneInput(event.target.value))} placeholder="09111234567" />
          </Field>
          <WorkingHours value={form.workingHours} onChange={(value) => update('workingHours', value)} disabled={saving} />
          <Field label="توضیحات" error={fieldErrors.notes} className="full">
            <textarea value={form.notes} onChange={(event) => update('notes', event.target.value)} placeholder="توضیحات اختیاری دربارهٔ امدادگر…" />
          </Field>
        </div>}
      </form>
      {alertError ? (
        <div className="rescuer-swal-backdrop" role="presentation">
          <section className="rescuer-swal" role="alertdialog" aria-modal="true" aria-labelledby="rescuer-swal-title" aria-describedby="rescuer-swal-message">
            <span className="rescuer-swal-icon" aria-hidden="true">!</span>
            <h2 id="rescuer-swal-title">امکان ثبت امدادگر نیست</h2>
            <p id="rescuer-swal-message">{alertError}</p>
            <button type="button" className="btn btn-primary" onClick={() => setAlertError('')}>متوجه شدم</button>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
