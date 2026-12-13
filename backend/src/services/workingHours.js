'use strict';
const {z}=require('zod');
const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const workingHoursSchema=z.array(z.object({day:z.number().int().min(0).max(6),closed:z.boolean(),allDay:z.boolean(),start:time,end:time}).strict()).length(7).refine(rows=>new Set(rows.map(row=>row.day)).size===7,'روزهای هفته نباید تکراری باشند.').refine(rows=>rows.every(row=>row.closed||row.allDay||row.start!==row.end),'برای فعالیت شبانه‌روزی گزینه ۲۴ ساعته را انتخاب کنید.').nullable().optional();
const decodeHours=value=>value?typeof value==='string'?JSON.parse(value):value:null;
module.exports={workingHoursSchema,decodeHours};
