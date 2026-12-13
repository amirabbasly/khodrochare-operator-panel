'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { CANCEL_REASON_SUGGESTIONS, FOLLOW_UPS, STATUSES } from '@/lib/constants';
import { normalizePhoneInput, todayISO } from '@/lib/format';
import { Field, Modal, ConfirmDialog } from '@/components/ui';
import JalaliDateInput from '@/components/JalaliDateInput';
import AmountInput from '@/components/AmountInput';
import { LOAD_TYPES, formatAmount, previewCommission } from '@/lib/money';
import { useToast } from '@/components/ToastProvider';
import SuggestedRescuers from './SuggestedRescuers';
import SuggestedWorkshops from './SuggestedWorkshops';
import RescuerSearch from './RescuerSearch';

const emptyForm = {
  loadDate: todayISO(),
  customerName: '',
  customerPhone: '',
  vehicleName: '',
  carProblem: '',
  cityName: '',
  zoneName: '',
  originLatitude: null,
  originLongitude: null,
  locationResolved: false,
  rescuerId: '',
  rescuerName: '',
  address: '',
  description: '',
  status: 'pending',
  cancelReason: '',
  followUp: 'not_done',
  // ---------- مالی ----------
  amountReceived: 0,
  loadType: 'transport',
  garageDispatched: false,
  isPaid: false,
};

export default function LoadFormModal({ open, onClose, onSaved, zones = [], initial = null }) {
  const toast = useToast();
  const [form, setForm] = useState(emptyForm);
  const [manualRescuer, setManualRescuer] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationOptions, setLocationOptions] = useState([]);
  const [locationError, setLocationError] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [activeTab, setActiveTab] = useState('main');

  const [duplicate,setDuplicate]=useState(false);
  const isEdit = Boolean(initial?.id);

  useEffect(() => {
    if (!open) return;
    setDuplicate(false);
    setFieldErrors({});
    setFormError('');
    setActiveTab('main');

    if (initial) {
      setLocationQuery(initial.address || '');
      setLocationOptions([]);
      setLocationError('');
      const hasKnownRescuer = Boolean(initial.rescuerId);
      setManualRescuer(!hasKnownRescuer);
      setForm({
        loadDate: initial.loadDate || todayISO(),
        customerName: initial.customerName || '',
        customerPhone: initial.customerPhone || '',
        vehicleName: initial.vehicleName || '',
        carProblem: initial.carProblem || '',
        cityName: initial.cityName || '',
        zoneName: initial.zoneName || '',
        originLatitude: initial.originLatitude ?? null,
        originLongitude: initial.originLongitude ?? null,
        locationResolved: Boolean(initial.cityName),
        rescuerId: hasKnownRescuer ? String(initial.rescuerId) : '',
        rescuerName: hasKnownRescuer ? '' : initial.rescuerName || '',
        address: initial.address || '',
        description: initial.description || '',
        status: initial.status || 'pending',
        cancelReason: initial.cancelReason || '',
        followUp: initial.followUp || 'not_done',
        amountReceived: Number(initial.amountReceived || 0),
        loadType: initial.loadType || 'transport',
        garageDispatched: Boolean(initial.garageDispatched),
        isPaid: Boolean(initial.isPaid),
      });
    } else {
      setLocationQuery('');
      setLocationOptions([]);
      setLocationError('');
      setManualRescuer(false);
      setForm({ ...emptyForm, loadDate: todayISO() });
    }
  }, [open, initial]);

  const commission = previewCommission(form.amountReceived, form.loadType);

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value,...(key==='cityName'?{rescuerId:'',rescuerName:''}:{}) }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const selectLocation = (place) => {
    setForm((current) => ({ ...current, cityName: place.city || '', zoneName: place.district || place.street || '', address: place.label || current.address, originLatitude: place.latitude == null ? null : Number(place.latitude), originLongitude: place.longitude == null ? null : Number(place.longitude), locationResolved: true, rescuerId: '', rescuerName: '' }));
    setManualRescuer(false);
    setLocationQuery(place.label || '');
    setLocationOptions([]);
    setLocationError('');
  };

  const searchLocation = async () => {
    const query = locationQuery.trim();
    if (query.length < 3) { setLocationError('حداقل سه حرف از نشانی یا محدوده را وارد کنید.'); return; }
    setLocationBusy(true); setLocationError('');
    try {
      const places = await api.get('/rescuers/search-location', { q: query });
      const items = Array.isArray(places) ? places : places.items || [];
      setLocationOptions(items);
      if (!items.length) setLocationError('موقعیتی برای این نشانی پیدا نشد.');
    } catch (error) { setLocationError(error.message === 'Address search unavailable' ? 'سرویس نقشه موقتاً پاسخ نمی‌دهد؛ نام شهر را هم وارد کنید یا از محدوده‌های ثبت‌شده استفاده کنید.' : error.message || 'جست‌وجوی موقعیت انجام نشد.'); }
    finally { setLocationBusy(false); }
  };

  const handleSubmit = async (event,confirmExistingCustomer=false) => {
    if(saving)return;
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setFieldErrors({});

    const clientErrors = {};
    if (!form.customerName.trim()) clientErrors.customerName = 'نام امدادخواه الزامی است.';
    if (!/^09\d{9}$/.test(normalizePhoneInput(form.customerPhone))) {
      clientErrors.customerPhone = 'شماره تماس باید ۱۱ رقم و با ۰۹ شروع شود.';
    }
    if (!form.vehicleName.trim()) clientErrors.vehicleName = 'نام خودرو الزامی است.';
    if (!form.carProblem.trim()) clientErrors.carProblem = 'مشکل خودرو الزامی است.';
    if ((!isEdit || !form.cityName) && (!form.cityName || !form.locationResolved)) {
      clientErrors.location = 'محدودهٔ بار را جست‌وجو و یکی از موقعیت‌های پیشنهادی را انتخاب کنید.';
    }
    if (!form.rescuerId && !manualRescuer && !form.rescuerName.trim()) {
      clientErrors.rescuerName = 'امدادگر را انتخاب کنید یا نام او را وارد کنید.';
    }
    if (manualRescuer && !form.rescuerName.trim()) {
      clientErrors.rescuerName = 'نام امدادگر را وارد کنید.';
    }
    if (form.status === 'cancelled' && !form.cancelReason.trim()) {
      clientErrors.cancelReason = 'برای کنسل کردن بار، دلیل کنسلی را وارد کنید.';
    }

    if (Object.keys(clientErrors).length) {
      setFieldErrors(clientErrors);
      const keys = Object.keys(clientErrors);
      setActiveTab(keys.some(key => ['amountReceived','loadType','garageDispatched','isPaid','status','followUp','cancelReason'].includes(key)) ? 'finance' : keys.some(key => ['address','description'].includes(key)) ? 'optional' : 'main');
      setSaving(false);
      return;
    }

    const payload = {
      confirmExistingCustomer,
      loadDate: form.loadDate,
      customerName: form.customerName.trim(),
      customerPhone: normalizePhoneInput(form.customerPhone),
      vehicleName: form.vehicleName.trim(),
      carProblem: form.carProblem.trim(),
      cityName: form.cityName.trim() || null,
      zoneName: form.zoneName.trim() || null,
      originLatitude: form.originLatitude === null ? null : Number(form.originLatitude),
      originLongitude: form.originLongitude === null ? null : Number(form.originLongitude),
      rescuerId: !manualRescuer && form.rescuerId ? Number(form.rescuerId) : null,
      rescuerName: manualRescuer ? form.rescuerName.trim() : null,
      address: form.address.trim() || null,
      description: form.description.trim() || null,
      status: form.status,
      cancelReason: form.status === 'cancelled' ? form.cancelReason.trim() : null,
      followUp: form.followUp,
      amountReceived: Number(form.amountReceived || 0),
      loadType: form.loadType,
      garageDispatched: form.garageDispatched,
      isPaid: form.isPaid,
    };

    try {
      const response = isEdit
        ? await api.patch(`/loads/${initial.id}`, payload)
        : await api.post('/loads', payload);
      toast.success(response.message || 'بار ذخیره شد.');
      onSaved?.(response.item);
      onClose?.();
    } catch (error) {
      if(error.details?.some?.(item=>item.field==='duplicateCustomer')){setDuplicate(true);return;}
      setDuplicate(false);
      const details = Array.isArray(error.details) ? error.details : [];
      const mapped = {};
      details.forEach((detail) => {
        if (detail.field) mapped[detail.field] = detail.message;
      });
      setFieldErrors(mapped);
      const keys = Object.keys(mapped);
      setActiveTab(keys.some(key => ['amountReceived','loadType','garageDispatched','isPaid','status','followUp','cancelReason'].includes(key)) ? 'finance' : keys.some(key => ['address','description'].includes(key)) ? 'optional' : 'main');
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <ConfirmDialog open={open&&duplicate} title="این مشتری قدیمی است" description="آیا مایل به ثبت مجدد رکورد هستید؟" confirmText="بله، ثبت مجدد رکورد" tone="primary" busy={saving} onClose={()=>{if(!saving)setDuplicate(false);}} onConfirm={()=>void handleSubmit({preventDefault(){}},true)}/>
    <Modal
      open={open&&!duplicate}
      title={isEdit ? `ویرایش بار #${initial?.id}` : 'ثبت بار جدید'}
      subtitle="اطلاعات امدادخواه و امدادگر را کامل وارد کنید."
      onClose={()=>{if(!saving)onClose?.();}}
      footer={
        <>
          {formError ? <span className="modal-note" style={{ color: 'var(--danger)' }}>{formError}</span> : null}
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            انصراف
          </button>
          <button type="submit" form="load-form" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner light" /> : null}
            {isEdit ? 'ذخیره تغییرات' : 'ثبت بار'}
          </button>
        </>
      }
    >
      <form id="load-form" onSubmit={handleSubmit}>
        <div className="form-tabs" role="tablist" aria-label="بخش‌های ثبت بار">
          {[['main','اطلاعات اصلی'],['finance','مالی و پیگیری'],['optional','اطلاعات اختیاری']].map(([id,label])=><button key={id} type="button" role="tab" id={`load-tab-${id}`} aria-selected={activeTab===id} aria-controls={`load-panel-${id}`} className={`form-tab ${activeTab===id?'active':''}`} onClick={()=>setActiveTab(id)}>{label}</button>)}
        </div>
        {activeTab==='main'&&<div role="tabpanel" id="load-panel-main" aria-labelledby="load-tab-main" className="form-grid form-tab-panel">
        <Field
          label="تاریخ بار (شمسی)"
          required
          className="full load-date-field"
          error={fieldErrors.loadDate}
          hint="به صورت ۱۴۰۴/۰۸/۱۳ تایپ کنید"
        >
          <JalaliDateInput
            value={form.loadDate}
            onChange={(iso) => update('loadDate', iso)}
            ariaLabel="تاریخ شمسی بار"
            allowToday
          />
        </Field>

        <section className="load-customer-box full" aria-labelledby="load-customer-heading">
          <header className="load-section-heading">
            <span className="load-section-icon" aria-hidden="true">۱</span>
            <div><h3 id="load-customer-heading">اطلاعات امدادخواه و خودرو</h3><p>مشخصات تماس و وضعیت خودروی امدادخواه را وارد کنید.</p></div>
          </header>
          <div className="form-grid load-customer-grid">
        <Field label="شماره تماس امدادخواه" required error={fieldErrors.customerPhone}>
          <input
            type="tel"
            dir="ltr"
            placeholder="۰۹۱۲۳۴۵۶۷۸۹"
            value={form.customerPhone}
            onChange={(event) => update('customerPhone', normalizePhoneInput(event.target.value))}
            required
          />
        </Field>

        <Field label="نام امدادخواه" required error={fieldErrors.customerName}>
          <input
            type="text"
            placeholder="مثلاً محمود رضایی"
            value={form.customerName}
            onChange={(event) => update('customerName', event.target.value)}
            required
          />
        </Field>

        <Field label="نام خودرو" required error={fieldErrors.vehicleName}>
          <input
            type="text"
            placeholder="مثلاً پژو ۲۰۶"
            value={form.vehicleName}
            onChange={(event) => update('vehicleName', event.target.value)}
            required
          />
        </Field>

        <Field label="مشکل خودرو" required error={fieldErrors.carProblem} className="full">
          <input
            type="text"
            placeholder="مثلاً روشن نشدن خودرو"
            value={form.carProblem}
            onChange={(event) => update('carProblem', event.target.value)}
            required
          />
        </Field>

        <Field label="محدوده و نشانی بار" required error={fieldErrors.location} className="full" hint="نام محله را وارد کنید؛ اگر نام در چند شهر مشترک باشد، شهر را هم بنویسید. شهر و محدوده خودکار تشخیص داده می‌شوند.">
          <div className="location-search-row">
            <input type="text" value={locationQuery} placeholder="مثلاً تجریش یا سعادت‌آباد" onChange={(event) => { setLocationQuery(event.target.value); setLocationOptions([]); setLocationError(''); setForm((current) => ({ ...current, cityName: '', zoneName: '', originLatitude: null, originLongitude: null, locationResolved: false, address: '', rescuerId: '', rescuerName: '' })); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void searchLocation(); } }} />
            <button type="button" className="btn btn-outline" onClick={() => void searchLocation()} disabled={locationBusy}>{locationBusy ? 'در حال جست‌وجو…' : 'جست‌وجوی محدوده'}</button>
          </div>
          {locationError ? <span className="field-error" role="alert">{locationError}</span> : null}
          {locationOptions.length ? <div className="location-options" role="listbox" aria-label="موقعیت‌های پیشنهادی">{locationOptions.map((place) => <button key={place.id || `${place.latitude}-${place.longitude}`} type="button" role="option" className="location-option" onClick={() => selectLocation(place)}><strong>{place.district || place.street || place.city || 'محدوده'}</strong><span><strong>{place.city || 'شهر نامشخص'}</strong>{place.province ? ` · استان ${place.province}` : ''}{place.district ? ` · ${place.district}` : ''}<br />{place.label}</span></button>)}</div> : null}
          {form.locationResolved && form.cityName ? <div className="location-detected"><strong>شهر: {form.cityName}</strong>{form.zoneName ? <span>محدوده: {form.zoneName}</span> : null}<span>{form.address}</span></div> : null}
          {form.locationResolved && form.originLatitude == null ? <small className="location-approximation">موقعیت از فهرست شهرها و محدوده‌ها تشخیص داده شد؛ پیشنهاد امدادگران بر اساس همین شهر و محدوده انجام می‌شود.</small> : null}
        </Field>
          </div>
        </section>

        <section className="load-rescuer-box full" aria-labelledby="load-rescuer-heading">
          <header className="load-section-heading">
            <span className="load-section-icon" aria-hidden="true">۲</span>
            <div><h3 id="load-rescuer-heading">انتخاب امدادگر</h3><p>ابتدا محدودهٔ بار را تعیین کنید؛ سپس امدادگر همان شهر را جست‌وجو و انتخاب کنید.</p></div>
          </header>
        <Field
          label="امدادگر"
          required
          error={fieldErrors.rescuerId || fieldErrors.rescuerName}
          hint={manualRescuer ? undefined : 'از فهرست امدادگران انتخاب کنید.'}
        >
          {manualRescuer ? (
            <input
              type="text"
              placeholder="نام و نام خانوادگی امدادگر"
              value={form.rescuerName}
              onChange={(event) => update('rescuerName', event.target.value)}
            />
          ) : (
            <RescuerSearch cityName={form.cityName} zoneName={form.zoneName} value={form.rescuerId} selectedName={form.rescuerName||initial?.rescuerName} onSelect={item=>setForm(old=>({...old,rescuerId:item?String(item.id):'',rescuerName:item?.fullName||''}))} onManual={()=>{setManualRescuer(true);update('rescuerId','');}}/>
          )}
          {manualRescuer ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ alignSelf: 'flex-start', paddingInline: 0 }}
              onClick={() => {
                setManualRescuer(false);
                update('rescuerName', '');
              }}
            >
              ↩ بازگشت به فهرست امدادگران
            </button>
          ) : null}
        </Field>

        <SuggestedRescuers form={form} onSelect={item=>{setManualRescuer(false);setForm(old=>({...old,rescuerId:String(item.id),rescuerName:item.fullName}));}}/>


        {form.loadType==='garage_dispatch'&&<SuggestedWorkshops form={form}/>}
        </section>
        </div>}

        {activeTab==='finance'&&<div role="tabpanel" id="load-panel-finance" aria-labelledby="load-tab-finance" className="form-grid form-tab-panel">
        <div className="field full money-panel">
          <div className="money-panel-title">💰 اطلاعات مالی بار</div>

          <div className="money-grid">
            <div className="field">
              <label>مبلغ دریافت‌شده از امدادخواه</label>
              <AmountInput
                value={form.amountReceived}
                onChange={(amount) => update('amountReceived', amount)}
                ariaLabel="مبلغ دریافت‌شده"
              />
              {fieldErrors.amountReceived ? (
                <span className="field-error">{fieldErrors.amountReceived}</span>
              ) : null}
            </div>

            <div className="field">
              <label>نوع بار</label>
              <select value={form.loadType} onChange={(event) => update('loadType', event.target.value)}>
                {LOAD_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.icon} {type.label}
                  </option>
                ))}
              </select>
              {fieldErrors.loadType ? (
                <span className="field-error">{fieldErrors.loadType}</span>
              ) : null}
            </div>

            <div className="commission-preview">
              <span className="text-xs text-muted">سهم خودرو چاره (خودکار)</span>
              <span className="commission-value">{formatAmount(commission.amount)} تومان</span>
              <span className="text-xs text-muted">
                {commission.rate}٪ از {formatAmount(form.amountReceived)} تومان
              </span>
              <span className="text-xs rescuer-share">
                سهم امدادگر: {formatAmount(Math.max(0, Number(form.amountReceived || 0) - commission.amount))} تومان
              </span>
            </div>
          </div>

          <div className="money-flags">
            {form.loadType === 'garage_dispatch' ? (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.garageDispatched}
                  onChange={(event) => update('garageDispatched', event.target.checked)}
                />
                خودرو به تعمیرگاه اعزام شد
              </label>
            ) : null}

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.isPaid}
                onChange={(event) => update('isPaid', event.target.checked)}
              />
              سهم امدادگر پرداخت شده است
            </label>
          </div>
        </div>

        <Field label="وضعیت بار" error={fieldErrors.status}>
          <select value={form.status} onChange={(event) => update('status', event.target.value)}>
            {STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="وضعیت پیگیری" error={fieldErrors.followUp}>
          <select value={form.followUp} onChange={(event) => update('followUp', event.target.value)}>
            {FOLLOW_UPS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>

        {form.status === 'cancelled' ? (
          <Field label="دلیل کنسلی" required error={fieldErrors.cancelReason} className="full">
            <input
              type="text"
              list="cancel-reasons"
              placeholder="دلیل کنسل شدن بار"
              value={form.cancelReason}
              onChange={(event) => update('cancelReason', event.target.value)}
            />
            <datalist id="cancel-reasons">
              {CANCEL_REASON_SUGGESTIONS.map((reason) => (
                <option key={reason} value={reason} />
              ))}
            </datalist>
          </Field>
        ) : null}
        </div>}

        {activeTab==='optional'&&<div role="tabpanel" id="load-panel-optional" aria-labelledby="load-tab-optional" className="form-grid form-tab-panel">
          {form.locationResolved ? <Field label="نشانی دقیق امدادخواه" error={fieldErrors.address} className="full" hint="در صورت نیاز، پلاک و جزئیات نشانی را اینجا وارد کنید."><input type="text" placeholder="خیابان، کوچه، پلاک یا نشانهٔ نزدیک" value={form.address} onChange={(event) => update('address', event.target.value)} /></Field> : <p className="form-tab-hint">پس از انتخاب محدوده، امکان وارد کردن نشانی دقیق در این تب نمایش داده می‌شود.</p>}
          <Field label="توضیحات تکمیلی" error={fieldErrors.description} className="full">
            <textarea placeholder="توضیحات اختیاری دربارهٔ بار…" value={form.description} onChange={(event) => update('description', event.target.value)} />
          </Field>
        </div>}
      </form>
    </Modal></>
  );
}
