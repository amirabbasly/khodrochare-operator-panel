'use strict';
const {Db}=require('../db');const {ApiError}=require('../utils/http');
async function deleteRescuer(db,id,actor){
 const row=await db.one('SELECT r.*,al.app_user_id FROM rescuers r LEFT JOIN rescuer_app_links al ON al.rescuer_id=r.id WHERE r.id=$1',[id]);if(!row)throw ApiError.notFound('امدادگر پیدا نشد.');
 if(row.app_user_id){const source=require('./superAppClient');let detail;try{detail=await source.callOperator(actor,'/users/'+row.app_user_id);}catch(e){if(e.status!==404)throw e;}
  if(detail?.user&&!detail.user.deletedAt)await source.callOperator(actor,'/users/'+row.app_user_id+'/delete',{method:'POST',body:{confirmation:'DELETE',phone:detail.user.phone,reason:'حذف امدادگر توسط مدیر از فهرست امدادگران'}});
 }
 const client=await db.pool.connect(),tx=new Db(client,db.driver);try{await tx.query('BEGIN');
  await tx.query("UPDATE loads SET rescuer_name=CASE WHEN rescuer_name IS NULL OR rescuer_name='' THEN $1 ELSE rescuer_name END,rescuer_id=NULL WHERE rescuer_id=$2",[[row.first_name,row.last_name].filter(Boolean).join(' '),id]);
  await tx.query('DELETE FROM rescuer_app_links WHERE rescuer_id=$1',[id]);await tx.query('DELETE FROM rescuers WHERE id=$1',[id]);await tx.query('COMMIT');
 }catch(e){await tx.query('ROLLBACK');throw e;}finally{client.release();}
}
module.exports={deleteRescuer};
