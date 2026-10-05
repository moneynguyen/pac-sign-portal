import { useEffect, useRef, useState } from 'react';
import { Mail, CheckCircle2 } from 'lucide-react';
import { apiPortalService } from '../../services/apiPortalService';
import type { SigningAccessRequestStatus } from '../../types/portal';
import { FeedbackModal } from './FeedbackModal';

export function SigningAccessRequest({userId}:{userId:string}) {
  const [status,setStatus]=useState<SigningAccessRequestStatus|null>(null);
  const [loading,setLoading]=useState(true);
  const [sending,setSending]=useState(false);
  const [loadError,setLoadError]=useState(false);
  const [notice,setNotice]=useState<{type:'success'|'error';message:string}|null>(null);
  const busy=useRef(false);
  useEffect(()=>{
    let mounted=true;
    const load=()=>apiPortalService.getSigningAccessRequestStatus().then(result=>{if(mounted){setStatus(result);setLoadError(false);}}).catch(()=>{if(mounted)setLoadError(true);}).finally(()=>{if(mounted)setLoading(false);});
    void load();
    const timer=window.setInterval(load,60_000);
    return ()=>{mounted=false;window.clearInterval(timer);};
  },[userId]);
  const send=async()=>{
    if(busy.current || !status?.canRequest || loadError)return;
    busy.current=true;setSending(true);
    try{
      const result=await apiPortalService.requestSigningAccess();
      setStatus(result);
      setNotice({type:result.sent?'success':'error',message:result.message});
    }catch(error){
      setNotice({type:'error',message:error instanceof Error?error.message:'Không thể gửi yêu cầu.'});
      // A lost SMTP response might already be successful: refresh before enabling another attempt.
      setLoadError(true);
      try{setStatus(await apiPortalService.getSigningAccessRequestStatus());setLoadError(false);}catch{/* Refresh again on the next scheduled status check. */}
    }finally{busy.current=false;setSending(false);}
  };
  return <div style={{marginTop:16}}>
    <FeedbackModal type={notice?.type} message={notice?.message || null} onClose={()=>setNotice(null)}/>
    {status?.active ? <p>Admin đã bật quyền ký. Vui lòng tải lại trang để cập nhật quyền.</p> : <>
      <button className="btn btn-primary btn-lg" type="button" disabled={loading || sending || loadError || !status?.canRequest} onClick={send}>
        {status?.lastSentAt && !status.canRequest ? <CheckCircle2 size={18} aria-hidden="true"/> : <Mail size={18} aria-hidden="true"/>}
        {loading?'Đang tải…':sending?'Đang gửi…':status?.pending?'Đang xử lý yêu cầu…':status?.lastSentAt && !status.canRequest?'Đã gửi yêu cầu đến Admin':'Gửi yêu cầu cấp quyền ký'}
      </button>
      {status?.lastSentAt && <p style={{marginTop:12,fontSize:14}}>Lần gửi thành công: {new Date(status.lastSentAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})} (ICT).</p>}
      {status?.nextAllowedAt && <p style={{marginTop:8,fontSize:14}}>Có thể gửi lại từ {new Date(status.nextAllowedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})} (ICT), nếu chưa được bật quyền ký.</p>}
      {loadError && <p role="alert" style={{marginTop:12}}>Không thể tải trạng thái yêu cầu. Vui lòng tải lại trang.</p>}
      {!status?.lastSentAt && !status?.nextAllowedAt && <p style={{marginTop:12,fontSize:14}}>Hệ thống gửi email đến Admin để xin cấp quyền ký, không tự động cấp quyền.</p>}
    </>}
  </div>;
}
