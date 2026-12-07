'use client';

import { useEffect, useState } from 'react';
import WorkingHours from './WorkingHours';
import { api } from '@/lib/api';
import { WORK_TYPES } from '@/lib/constants';
import { normalizePhoneInput } from '@/lib/format';
import { Field, Modal } from '@/components/ui';
import { useToast } from '@/components/ToastProvider';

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

  const isEdit = Boolean(initial?.id);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError('');
    setLocationError('');
    setLocationOptions([]);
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

  const detectActivityLocation = () => {
    if (!navigator.geolocation) {
      setLocationError('موقعیت‌یابی در این دستگاه در دسترس نیست؛ نام شهر و محدوده را جست‌وجو کنید.');
      return;
    }
    setLocationBusy(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition(async (position) => {
      try {
        const place = await api.post('/rescuers/resolve-location', {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        if (!place.city) throw new Error('شهر از موقعیت فعلی تشخیص داده نشد؛ محدوده را جست‌وجو کنید.');
        selectActivityLocation({ ...place, latitude: position.coords.latitude, longitude: position.coords.longitude });
      } catch (error) {
        setLocationError(error.message || 'تشخیص موقعیت انجام نشد؛ محدوده را جست‌وجو کنید.');
      } finally {
        setLocationBusy(false);
      }
    }, (error) => {
      setLocationBusy(false);
      setLocationError(error.code === 1
        ? 'اجازهٔ موقعیت مکانی داده نشد؛ نام شهر و محدوده را جست‌وجو کنید.'
        : 'موقعیت فعلی دریافت نشد؛ نام شهر و محدوده را جست‌وجو کنید.');
    }, { enableHighAccuracy: true, maximumAge: 60000, timeout: 15000 });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setFormError('');
    setFieldErrors({});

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
      setFormError('ثبت انجام نشد؛ موارد مشخص‌شده را کامل کنید.');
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
      setFormError(error.message || 'ثبت امدادگر انجام نشد. دوباره تلاش کنید.');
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
          <button type="submit" form="rescuer-form" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner light" /> : null}
            {saving ? 'در حال ثبت…' : isEdit ? 'ذخیره تغییرات' : 'ثبت امدادگر'}
          </button>
        </>
      )}
    >
      <form id="rescuer-form" onSubmit={handleSubmit} className="form-grid" noValidate>
        <Field label="نام" error={fieldErrors.firstName}>
          <input type="text" value={form.firstName} onChange={(event) => update('firstName', event.target.value)} placeholder="مثلاً امیر" />
        </Field>
        <Field label="نام خانوادگی" error={fieldErrors.lastName}>
          <input type="text" value={form.lastName} onChange={(event) => update('lastName', event.target.value)} placeholder="مثلاً کریمی" />
        </Field>
        <Field label="شماره تماس امدادگر" error={fieldErrors.phone}>
          <input type="tel" dir="ltr" value={form.phone} onChange={(event) => update('phone', normalizePhoneInput(event.target.value))} placeholder="09111234567" />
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
            <p>نام محله یا شهر را جست‌وجو کنید تا شهر و محدوده به‌صورت خودکار تشخیص داده شود. مختصات دقیق اختیاری است.</p>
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
            <button type="button" className="btn btn-outline" onClick={detectActivityLocation} disabled={locationBusy || saving} aria-label="تشخیص با GPS">
              موقعیت فعلی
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
        </section>

        <WorkingHours value={form.workingHours} onChange={(value) => update('workingHours', value)} disabled={saving} />
        <Field label="توضیحات" error={fieldErrors.notes} className="full">
          <textarea value={form.notes} onChange={(event) => update('notes', event.target.value)} placeholder="توضیحات اختیاری دربارهٔ امدادگر…" />
        </Field>
        <div className="field full">
          <label className="checkbox-row">
            <input type="checkbox" checked={form.isActive} onChange={(event) => update('isActive', event.target.checked)} />
            امدادگر فعال است و می‌تواند بار بگیرد
          </label>
        </div>
      </form>
    </Modal>
  );
}
