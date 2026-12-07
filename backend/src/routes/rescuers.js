'use strict';

const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db');
const {
  parse,
  text,
  optionalText,
  optionalPhone,
  id: idSchema,
  workTypeEnum,
} = require('../utils/validation');
const {
  ApiError,
  asyncHandler,
  createWhere,
  buildUpdate,
  parsePagination,
  paginationMeta,
} = require('../utils/http');
const { publicRescuer } = require('../utils/serialize');
const { authRequired, adminOnly } = require('../middleware/auth');
const { toSearchTokens, rebuildRescuerSearchText } = require('../services/searchIndex');
const { resolveLocation } = require('../utils/locations');

const router = express.Router();

router.use(authRequired);

const RESCUER_SELECT = `
  al.app_user_id, al.verification_status, al.activity_city, al.activity_district, al.synced_at,
  r.id, r.first_name, r.last_name, r.phone, r.vehicle, r.plate,
  r.zone_id, r.city_id, r.activity_latitude, r.activity_longitude, r.activity_radius_km, r.work_type, r.merged_work_types, r.is_active, r.working_hours, r.notes, r.created_at, r.updated_at,
  z.name AS zone_name,
  c.name AS city_name,
  COALESCE(s.total_loads, 0)     AS total_loads,
  COALESCE(s.confirmed_loads, 0) AS confirmed_loads,
  COALESCE(s.cancelled_loads, 0) AS cancelled_loads,
  COALESCE(s.billed_amount, 0)   AS billed_amount,
  COALESCE(s.paid_amount, 0)     AS paid_amount,
  COALESCE(s.earned_amount, 0)   AS earned_amount,
  COALESCE(s.paid_loads, 0)      AS paid_loads,
  COALESCE(s.unpaid_loads, 0)    AS unpaid_loads
`;

const RESCUER_FROM = `
  FROM rescuers r
  LEFT JOIN rescuer_app_links al ON al.rescuer_id=r.id
  LEFT JOIN zones z ON z.id = r.zone_id
  LEFT JOIN cities c ON c.id = r.city_id
  LEFT JOIN (
    SELECT rescuer_id,
           COUNT(*)::int AS total_loads,
           SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END)::int AS confirmed_loads,
           SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END)::int AS cancelled_loads,
           SUM(CASE WHEN status <> 'cancelled' THEN commission_amount ELSE 0 END) AS billed_amount,
           SUM(CASE WHEN status <> 'cancelled' AND is_paid THEN commission_amount ELSE 0 END) AS paid_amount,
           SUM(CASE WHEN status <> 'cancelled' AND is_paid THEN 1 ELSE 0 END)::int AS paid_loads,
           SUM(CASE WHEN status <> 'cancelled' AND is_paid = FALSE THEN 1 ELSE 0 END)::int AS unpaid_loads,
           SUM(CASE WHEN status <> 'cancelled' THEN amount_received - commission_amount ELSE 0 END) AS earned_amount
    FROM loads
    GROUP BY rescuer_id
  ) s ON s.rescuer_id = r.id
`;

const baseSchema = z.object({
  workingHours: require('../services/workingHours').workingHoursSchema,
  firstName: text(80).min(1, 'نام امدادگر را وارد کنید.'),
  lastName: text(80).min(1, 'نام خانوادگی امدادگر را وارد کنید.'),
  phone: optionalPhone,
  vehicle: text(80).min(1, 'خودروی امدادگر را وارد کنید.'),
  plate: text(30).min(1, 'پلاک خودرو را وارد کنید.'),
  zoneId: idSchema.nullish(),
  cityId: idSchema.nullish(),
  // اپراتور شهر و محدوده را خودش تایپ می‌کند (ورودی متنی، نه انتخاب از فهرست)
  zoneName: optionalText(80),
  cityName: optionalText(80),
  activityLatitude: z.number().min(-90).max(90).nullable().optional(),
  activityLongitude: z.number().min(-180).max(180).nullable().optional(),
  activityRadiusKm: z.number().int().min(1).max(60).optional().default(60),
  workType: workTypeEnum,
  isActive: z.boolean().optional(),
  notes: optionalText(500),
});

const createSchema = baseSchema;

const updateSchema = baseSchema.partial();

const LOCATION_FIELDS = ['zoneId', 'cityId', 'zoneName', 'cityName', 'activityLatitude', 'activityLongitude', 'activityRadiusKm'];

function hasLocationInput(body) {
  return LOCATION_FIELDS.some((field) => field in body);
}

function buildSearch(where, q) {
  for (const token of toSearchTokens(q)) {
    where.add('r.search_text LIKE ?', `%${token}%`);
  }
}

const SORTABLE = {
  total: 'COALESCE(s.total_loads, 0)',
  confirmed: 'COALESCE(s.confirmed_loads, 0)',
  cancelled: 'COALESCE(s.cancelled_loads, 0)',
  name: 'r.last_name',
  newest: 'r.created_at',
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 200 });
    const where = createWhere();

    if (req.query.zoneId) where.add('r.zone_id = ?', Number(req.query.zoneId));
    if (req.query.cityId) where.add('r.city_id = ?', Number(req.query.cityId));
    if(req.query.cityName)where.add(require('../services/dispatchDirectory').citySql+' = ?',require('../services/dispatchDirectory').cityKey(req.query.cityName));
    if (req.query.workType) where.add('r.work_type = ?', String(req.query.workType));
    if (req.query.isActive === 'true') where.raw('r.is_active = TRUE');
    if (req.query.isActive === 'false') where.raw('r.is_active = FALSE');
    buildSearch(where, String(req.query.q || '').trim());

    const orderBy = SORTABLE[String(req.query.sort || '')] || SORTABLE.name;
    const direction = String(req.query.order || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

    const total = Number(
      await db.scalar(
        `SELECT COUNT(*)::int AS count FROM rescuers r
         LEFT JOIN rescuer_app_links al ON al.rescuer_id=r.id
         LEFT JOIN zones z ON z.id = r.zone_id
         LEFT JOIN cities c ON c.id = r.city_id
         ${where.sql}`,
        where.params
      )
    );

    const rows = await db.many(
      `SELECT ${RESCUER_SELECT} ${RESCUER_FROM} ${where.sql}
       ORDER BY r.is_active DESC, ${orderBy} ${direction}
       LIMIT $${where.params.length + 1} OFFSET $${where.params.length + 2}`,
      [...where.params, limit, offset]
    );

    const summary = await db.one(
      `SELECT COUNT(*)::int AS total,
              SUM(CASE WHEN r.is_active THEN 1 ELSE 0 END)::int AS active,
              SUM(CASE WHEN r.work_type = 'garage' THEN 1 ELSE 0 END)::int AS garages
       FROM rescuers r
       LEFT JOIN rescuer_app_links al ON al.rescuer_id=r.id
       LEFT JOIN zones z ON z.id = r.zone_id
       LEFT JOIN cities c ON c.id = r.city_id
       ${where.sql}`,
      where.params
    );

    let appStatusStale=false;
    const appIds=rows.map(row=>row.app_user_id).filter(Boolean),liveStatus=new Map();
    if(appIds.length){try{for(let index=0;index<appIds.length;index+=50){const result=await require('../services/superAppClient').callOperator(req.user,'/driver-dispatch?ids='+appIds.slice(index,index+50).join(','),{timeoutMs:3000});for(const item of result.items)liveStatus.set(item.id,item);}
      for(const row of rows){if(!row.app_user_id)continue;const live=liveStatus.get(row.app_user_id);if(live)row.verification_status=live.verificationStatus;else{row.app_user_id=null;row.verification_status=null;}}
    }catch{appStatusStale=true;}}
    const normalizePhone=require('../services/rescuerMerge').normalizePhone,unlinkedPhones=[...new Set(rows.filter(row=>!row.app_user_id&&row.phone).map(row=>normalizePhone(row.phone)).filter(Boolean))];
    if(unlinkedPhones.length){try{
      const source=require('../services/superAppClient'),requested=new Set(unlinkedPhones);
      const response=await source.callOperator(req.user,'/driver-verifications?status=ALL&limit=50&phones='+encodeURIComponent(unlinkedPhones.join(',')),{timeoutMs:5000});
      let candidates=response.items||[];
      // Older API builds ignore the phones query parameter. Fall back to its
      // established single-query search so manually entered drivers still match.
      const ignoredBatch=candidates.some(item=>!requested.has(normalizePhone(item.phone)))||(!candidates.length&&Number(response.pagination?.total||0)>0);
      if(ignoredBatch){
        const found=await Promise.all(unlinkedPhones.map(phone=>source.callOperator(req.user,'/driver-verifications?status=ALL&limit=50&q='+encodeURIComponent(phone),{timeoutMs:5000}).catch(()=>null)));
        candidates=found.flatMap(value=>value?.items||[]);
      }
      const matches=new Map(candidates.filter(item=>requested.has(normalizePhone(item.phone))).map(item=>[normalizePhone(item.phone),item]));
      for(const row of rows){const matched=matches.get(normalizePhone(row.phone));if(matched){row.matched_app_user_id=matched.id;row.matched_verification_status=matched.verificationStatus;row.activity_city=matched.activityCity||row.activity_city;row.activity_district=matched.activityDistrict||row.activity_district;}}
    }catch{appStatusStale=true;}}
    res.json({
      appStatusStale,
      items: rows.map(publicRescuer),
      pagination: paginationMeta({ page, limit, total }),
      summary: {
        total: Number(summary?.total || 0),
        active: Number(summary?.active || 0),
        garages: Number(summary?.garages || 0),
      },
    });
  })
);

router.post('/merge-duplicates',adminOnly,asyncHandler(async(req,res)=>{
 const drivers=[];let page=1;
 while(true){const value=await require('../services/superAppClient').callOperator(req.user,`/driver-verifications?status=ALL&limit=50&page=${page}`);drivers.push(...value.items);if(page>=value.pagination.totalPages)break;if(++page>10000)throw ApiError.badRequest('تعداد صفحات بیش از حد مجاز است.');}
 const result=await require('../services/rescuerMerge').mergeRescuers(await getDb(),drivers,req.user);res.json({...result,message:'یکپارچه‌سازی امدادگران با حفظ سوابق انجام شد.'});
}));
router.get('/suggestions',asyncHandler(async(req,res)=>{
 const result=await require('../services/dispatchDirectory').suggest(await getDb(),req.user,req.query);res.json(result);
}));
router.post('/resolve-location',asyncHandler(async(req,res)=>{
 const point=parse(z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).strict(),req.body);
 const result=await require('../services/superAppClient').callOperator(req.user,'/locations/reverse',{method:'POST',body:point,timeoutMs:10000});
 res.json(result);
}));
router.get('/search-location',asyncHandler(async(req,res)=>{
 const {q}=parse(z.object({q:z.string().trim().min(3).max(150)}),req.query);
 const geography=require('../services/iranGeography');
 const db=await getDb();
 const catalog=await db.many('SELECT province_name,city_name,area_name,aliases FROM iran_locations');
 const match=geography.matchCatalog(q,catalog.map(row=>({province:row.province_name,city:row.city_name,area:row.area_name,aliases:row.aliases})));
 const contextualQuery=match?[match.area,match.city,match.province].filter(Boolean).join('، '):q;
 let result=[];
 try{result=await require('../services/superAppClient').callOperator(req.user,'/locations/search?q='+encodeURIComponent(contextualQuery),{timeoutMs:10000});}
 catch(error){if(!match)throw error;}
 if(!match){res.json(result);return;}
 const key=geography.normalize;
 const places=(Array.isArray(result)?result:result.items||[]).filter(place=>{
  const foundCity=key(place.city||'');
  return !foundCity||foundCity===key(match.city)||foundCity===key(match.province)||foundCity.includes(key(match.city));
 }).map(place=>{
  const district=match.area||place.district||place.street||'';
  const label=[match.province,match.city,district,place.street].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join('، ');
  return {...place,province:match.province,city:match.city,district,street:place.street||district,label};
 });
 if(places.length){res.json(places);return;}
 const area=match.area||'';
 const label=[match.province,match.city,area].filter(Boolean).join('، ');
 res.json([{id:`catalog:${geography.normalize(label)}`,latitude:null,longitude:null,province:match.province,city:match.city,district:area,street:area,label,catalogMatch:true}]);
}));
router.post('/application-select',asyncHandler(async(req,res)=>{
 const {appUserId}=parse(z.object({appUserId:z.string().uuid()}),req.body);
 const source=require('../services/superAppClient');
 const state=await source.callOperator(req.user,'/driver-dispatch?availability=1&ids='+appUserId);
 if(!state.items[0]?.eligible)throw ApiError.conflict('این امدادگر دیگر آماده دریافت بار نیست؛ پیشنهادها را دوباره دریافت کنید.');
 const value=await source.callOperator(req.user,'/driver-verifications/'+appUserId);
 if(!value.user?.isActive||value.user.verificationStatus!=='APPROVED')throw ApiError.conflict('وضعیت حساب تغییر کرده است؛ پیشنهادها را دوباره دریافت کنید.');
 await require('../services/rescuerMerge').mergeRescuers(await getDb(),[value.user],req.user,{partial:true});
 const row=await (await getDb()).one(`SELECT ${RESCUER_SELECT} ${RESCUER_FROM} WHERE al.app_user_id=$1`,[appUserId]);res.json({item:publicRescuer(row)});
}));
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const row = await db.one(
      `SELECT ${RESCUER_SELECT} ${RESCUER_FROM} WHERE r.id = $1`,
      [Number(req.params.id)]
    );
    if (!row) throw ApiError.notFound('امدادگر مورد نظر پیدا نشد.');

    const recentLoads = await db.many(
      `SELECT l.id, l.load_date, l.customer_name, l.vehicle_name, l.car_problem, l.status,
              l.cancel_reason, l.follow_up, l.amount_received, l.load_type,
              l.commission_rate, l.commission_amount, l.is_paid, c.name AS city_name
       FROM loads l
       LEFT JOIN cities c ON c.id = l.city_id
       WHERE l.rescuer_id = $1
       ORDER BY l.load_date DESC, l.id DESC
       LIMIT 10`,
      [row.id]
    );

    res.json({
      item: publicRescuer(row),
      recentLoads: recentLoads.map((load) => ({
        id: load.id,
        loadDate: load.load_date,
        customerName: load.customer_name,
        vehicleName: load.vehicle_name,
        carProblem: load.car_problem,
        cityName: load.city_name,
        status: load.status,
        cancelReason: load.cancel_reason,
        followUp: load.follow_up,
        amountReceived: Number(load.amount_received || 0),
        loadType: load.load_type,
        commissionRate: Number(load.commission_rate || 0),
        commissionAmount: Number(load.commission_amount || 0),
        isPaid: Boolean(load.is_paid),
      })),
    });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parse(createSchema, req.body);
    const db = await getDb();
    const normalizedPhone=require('../services/rescuerMerge').normalizePhone(data.phone);
    if(normalizedPhone){const existing=(await db.many('SELECT id,phone FROM rescuers')).find(row=>require('../services/rescuerMerge').normalizePhone(row.phone)===normalizedPhone);if(existing)throw ApiError.conflict('این شماره قبلاً برای امدادگر ثبت شده است؛ رکورد موجود را ویرایش کنید.');data.phone=normalizedPhone;}
    const location = await resolveLocation(db, data);

    const created = await db.one(
      `INSERT INTO rescuers
        (first_name, last_name, phone, vehicle, plate, zone_id, city_id, activity_latitude, activity_longitude, activity_radius_km, work_type, is_active, notes, working_hours)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      [
        data.firstName,
        data.lastName,
        data.phone,
        data.vehicle,
        data.plate,
        location.zoneId,
        location.cityId,
        data.activityLatitude ?? null,
        data.activityLongitude ?? null,
        data.activityRadiusKm ?? 60,
        data.workType,
        data.isActive !== false,
        data.notes,
        data.workingHours ? JSON.stringify(data.workingHours) : null,
      ]
    );

    await rebuildRescuerSearchText(db, created.id);
    const row = await db.one(`SELECT ${RESCUER_SELECT} ${RESCUER_FROM} WHERE r.id = $1`, [created.id]);
    res.status(201).json({ item: publicRescuer(row), message: 'امدادگر جدید ثبت شد.' });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const rescuerId = Number(req.params.id);
    const data = parse(updateSchema, req.body);
    const db = await getDb();

    const current = await db.one('SELECT * FROM rescuers WHERE id = $1', [rescuerId]);
    if (!current) throw ApiError.notFound('امدادگر مورد نظر پیدا نشد.');

    let location = {};
    if (hasLocationInput(req.body)) {
      const wantsCity = Boolean(data.cityId) || Boolean(data.cityName);
      const resolved = await resolveLocation(db, {
        cityId: data.cityId ?? null,
        cityName: data.cityName ?? null,
        zoneName: data.zoneName ?? null,
        zoneId: data.zoneId ?? null,
      });
      location = {
        city_id: wantsCity ? resolved.cityId : current.city_id || null,
        zone_id: resolved.zoneId ?? (wantsCity ? null : current.zone_id || null),
        activity_latitude: data.activityLatitude ?? current.activity_latitude ?? null,
        activity_longitude: data.activityLongitude ?? current.activity_longitude ?? null,
      };
    }

    const changes = buildUpdate({
      working_hours: 'workingHours' in req.body ? (data.workingHours ? JSON.stringify(data.workingHours) : null) : undefined,
      first_name: data.firstName,
      last_name: data.lastName,
      phone: 'phone' in req.body ? data.phone : undefined,
      vehicle: data.vehicle,
      plate: data.plate,
      work_type: data.workType,
      merged_work_types: data.workType && data.workType !== current.work_type ? JSON.stringify([data.workType]) : undefined,
      is_active: typeof data.isActive === 'boolean' ? data.isActive : undefined,
      notes: 'notes' in req.body ? data.notes : undefined,
      activity_latitude: 'activityLatitude' in req.body ? data.activityLatitude : undefined,
      activity_longitude: 'activityLongitude' in req.body ? data.activityLongitude : undefined,
      activity_radius_km: 'activityRadiusKm' in req.body ? data.activityRadiusKm : undefined,
      ...location,
    });

    if (changes.isEmpty) throw ApiError.badRequest('هیچ تغییری برای به‌روزرسانی ارسال نشده است.');

    await db.query(
      `UPDATE rescuers SET ${changes.sql}, updated_at = NOW() WHERE id = $${changes.nextIndex}`,
      [...changes.params, rescuerId]
    );

    await rebuildRescuerSearchText(db, rescuerId);
    const row = await db.one(`SELECT ${RESCUER_SELECT} ${RESCUER_FROM} WHERE r.id = $1`, [rescuerId]);
    res.json({ item: publicRescuer(row), message: 'اطلاعات امدادگر به‌روزرسانی شد.' });
  })
);

router.delete(
  '/:id',
  adminOnly,
  asyncHandler(async (req, res) => {
    const rescuerId = Number(req.params.id);
    const db = await getDb();

    await require('../services/deleteRescuer').deleteRescuer(db,rescuerId,req.user);
    res.json({ message: 'امدادگر حذف شد.' });
  })
);

module.exports = router;
