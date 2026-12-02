'use strict';
const {Db}=require('../db');
const {rebuildRescuerSearchText}=require('./searchIndex');
const normalizePhone=value=>{let s=String(value||'').replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\D/g,'');if(s.startsWith('0098'))s='0'+s.slice(4);else if(s.startsWith('98'))s='0'+s.slice(2);return /^09\d{9}$/.test(s)?s:null;};
async function mergeRescuers(db,drivers,actor,{partial=false}={}){
 const client=await db.pool.connect(),tx=new Db(client,db.driver);let merged=0,created=0,linked=0;const links=[];
 try{await tx.query('BEGIN');if(db.driver==='pg')await tx.query('LOCK TABLE rescuers IN SHARE ROW EXCLUSIVE MODE');
 const oldLinks=await tx.many('SELECT * FROM rescuer_app_links'),driverById=new Map(drivers.map(row=>[row.id,row])),linkedPhones=new Map(oldLinks.filter(link=>driverById.has(link.app_user_id)).map(link=>[link.rescuer_id,normalizePhone(driverById.get(link.app_user_id).phone)]));
 if(partial){for(const driver of drivers)await tx.query('DELETE FROM rescuer_app_links WHERE app_user_id=$1',[driver.id]);}else await tx.query('DELETE FROM rescuer_app_links');
 const allRows=await tx.many('SELECT * FROM rescuers ORDER BY id'),phones=new Set(drivers.map(row=>normalizePhone(row.phone)));
 const rows=partial?allRows.filter(row=>phones.has(normalizePhone(row.phone))||linkedPhones.has(row.id)):allRows,groups=new Map();
 for(const row of rows){const phone=linkedPhones.get(row.id)||normalizePhone(row.phone);if(phone){const group=groups.get(phone)||[];group.push(row);groups.set(phone,group);}}
 const appByPhone=new Map();for(const driver of drivers){const phone=normalizePhone(driver.phone);if(phone)appByPhone.set(phone,driver);}
 for(const phone of new Set([...groups.keys(),...appByPhone.keys()])){
  const group=groups.get(phone)||[],driver=appByPhone.get(phone);let keep=group[0];
  if(!keep&&driver){const parts=driver.fullName.trim().split(/\s+/);keep=await tx.one(`INSERT INTO rescuers(first_name,last_name,phone,vehicle,plate,work_type,is_active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[parts[0].slice(0,80),parts.slice(1).join(' ').slice(0,80),phone,driver.vehicleType||'',driver.vehiclePlate||'',driver.services?.includes('TOWING')?(driver.services.includes('REPAIR')?'both':'transport'):'onsite_repair',driver.isActive]);created++;}
  if(!keep)continue;
  const changed=(partial?group.length===0:group.length!==1)||keep.phone!==phone;
  const workTypes=new Set(keep.merged_work_types?JSON.parse(keep.merged_work_types):[keep.work_type]);
  for(const duplicate of (partial?[]:group.slice(1))){
   for(const type of (duplicate.merged_work_types?JSON.parse(duplicate.merged_work_types):[duplicate.work_type]))workTypes.add(type);
   await tx.query('INSERT INTO rescuer_merge_audit(kept_id,removed_id,snapshot,actor_id) VALUES($1,$2,$3,$4)',[keep.id,duplicate.id,JSON.stringify(duplicate),actor.id]);
   await tx.query('UPDATE loads SET rescuer_id=$1 WHERE rescuer_id=$2',[keep.id,duplicate.id]);
   await tx.query('UPDATE rescuer_app_links SET rescuer_id=$1 WHERE rescuer_id=$2',[keep.id,duplicate.id]);
   for(const field of ['vehicle','plate','zone_id','city_id','working_hours'])if(!keep[field]&&duplicate[field])keep[field]=duplicate[field];
   if(keep.work_type!==duplicate.work_type)keep.work_type=keep.work_type==='garage'||duplicate.work_type==='garage'?'garage':'both';
   if(duplicate.notes)keep.notes=[keep.notes,duplicate.notes].filter(Boolean).join('\n');
   await tx.query('DELETE FROM rescuers WHERE id=$1',[duplicate.id]);merged++;
  }
  if(changed)await tx.query('UPDATE rescuers SET working_hours=$10,phone=$1,vehicle=$2,plate=$3,zone_id=$4,city_id=$5,notes=$6,work_type=$7,merged_work_types=$8,updated_at=NOW() WHERE id=$9',[phone,keep.vehicle,keep.plate,keep.zone_id,keep.city_id,keep.notes,keep.work_type,JSON.stringify([...workTypes]),keep.id,keep.working_hours||null]);
  if(driver){if(partial)await tx.query('DELETE FROM rescuer_app_links WHERE rescuer_id=$1',[keep.id]);links.push([driver.id,keep.id,driver.verificationStatus,driver.activityCity||null,driver.activityDistrict||null,driver.isActive]);linked++;}
  if(changed)await rebuildRescuerSearchText(tx,keep.id);
 }
 for(let start=0;start<links.length;start+=500){const batch=links.slice(start,start+500),params=batch.flat(),values=batch.map((_,index)=>'('+Array.from({length:6},(_,field)=>'$'+(index*6+field+1)).join(',')+')').join(',');await tx.query('INSERT INTO rescuer_app_links(app_user_id,rescuer_id,verification_status,activity_city,activity_district,is_active) VALUES '+values,params);}
 await tx.query('COMMIT');return {merged,created,linked};
 }catch(error){await tx.query('ROLLBACK');throw error;}finally{client.release();}
}
module.exports={normalizePhone,mergeRescuers};
