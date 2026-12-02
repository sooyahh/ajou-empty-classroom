import { useState } from 'react';
import { CheckCircle2, LogOut, Mail, ShieldCheck } from 'lucide-react';
import {
  AJOU_OTP_LENGTH,
  isAjouEmail,
  maskAjouEmail,
  sendAjouOtp,
  signOutAjou,
  verifyAjouOtp,
  type AjouAuthSession,
} from '../lib/ajouAuth';

interface AjouAuthInlineBoxProps {
  session: AjouAuthSession | null;
  onAuthChange: (session: AjouAuthSession | null) => void;
  title?: string;
  description?: string;
}

export function AjouAuthInlineBox({
  session,
  onAuthChange,
  title = '아주대학교 이메일 인증',
  description = '허위 등록을 막기 위해 @ajou.ac.kr 메일로 1회 인증 후 등록·확인·신고할 수 있어요.',
}: AjouAuthInlineBoxProps) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [isLocalMock, setIsLocalMock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (session) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-[12px] bg-sage-soft px-3.5 py-2.5 text-[12.5px]">
        <div className="flex min-w-0 items-center gap-2 text-sage">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.9} />
          <span className="truncate font-semibold">
            아주대 인증됨 · {maskAjouEmail(session.email)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            signOutAjou();
            onAuthChange(null);
            setStep('email');
            setCode('');
            setErrorMsg(null);
            setInfoMsg(null);
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11.5px] font-medium text-grey-700 hover:bg-white"
        >
          <LogOut className="h-3 w-3" strokeWidth={1.75} />
          변경
        </button>
      </div>
    );
  }

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmed = email.trim();
    if (!isAjouEmail(trimmed)) {
      setErrorMsg('아주대학교 이메일(@ajou.ac.kr) 주소를 입력해 주세요.');
      return;
    }
    try {
      setBusy(true);
      const res = await sendAjouOtp(trimmed);
      setIsLocalMock(res.isLocalMock);
      setStep('code');
      setInfoMsg(
        res.isLocalMock
          ? `로컬 개발 모드에서는 아무 ${AJOU_OTP_LENGTH}자리 숫자(예: 12345678)로 바로 인증할 수 있어요.`
          : `입력한 @ajou.ac.kr 메일로 ${AJOU_OTP_LENGTH}자리 인증코드를 보냈어요.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '인증코드 발송에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMsg(null);
    try {
      setBusy(true);
      const nextSession = await verifyAjouOtp(email, code);
      onAuthChange(nextSession);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '인증코드 확인에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-[14px] border border-brand-border bg-brand-soft/45 p-3.5">
      <div className="flex items-start gap-2">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.85} />
        <div>
          <div className="text-[13px] font-bold text-grey-900">{title}</div>
          <p className="mt-0.5 text-[12px] leading-relaxed text-grey-600">{description}</p>
        </div>
      </div>

      <div className="flex gap-1.5">
        <div className="relative flex-1">
          <Mail
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-grey-400"
            strokeWidth={1.75}
          />
          <input
            type="email"
            value={email}
            disabled={busy || step === 'code'}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && step === 'email') {
                e.preventDefault();
                void handleSendOtp();
              }
            }}
            placeholder="아이디@ajou.ac.kr"
            className="h-9 w-full rounded-[10px] bg-white pl-8 pr-2.5 text-[13px] text-grey-900 placeholder:text-grey-400 focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:bg-grey-100"
          />
        </div>
        {step === 'email' ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSendOtp()}
            className="shrink-0 rounded-[10px] bg-brand px-3 text-[12.5px] font-semibold text-on-color hover:bg-brand-hover disabled:opacity-60"
          >
            {busy ? '발송 중...' : '인증코드 발송'}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setStep('email');
              setCode('');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className="shrink-0 rounded-[10px] bg-white px-2.5 text-[12px] font-medium text-grey-600 hover:bg-grey-100"
          >
            메일 수정
          </button>
        )}
      </div>

      {step === 'code' && (
        <div className="flex gap-1.5">
          <input
            type="text"
            inputMode="numeric"
            maxLength={AJOU_OTP_LENGTH}
            value={code}
            disabled={busy}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, AJOU_OTP_LENGTH))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleVerifyOtp();
              }
            }}
            placeholder={
              isLocalMock
                ? `${AJOU_OTP_LENGTH}자리 숫자 (예: 12345678)`
                : `메일로 받은 ${AJOU_OTP_LENGTH}자리 코드`
            }
            className="h-9 flex-1 rounded-[10px] bg-white px-3 text-[13px] font-medium tracking-widest text-grey-900 placeholder:tracking-normal placeholder:text-grey-400 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
          <button
            type="button"
            disabled={busy || code.length !== AJOU_OTP_LENGTH}
            onClick={() => void handleVerifyOtp()}
            className="shrink-0 rounded-[10px] bg-grey-900 px-3.5 text-[12.5px] font-semibold text-white hover:bg-grey-800 disabled:opacity-50"
          >
            {busy ? '확인 중...' : '인증 완료'}
          </button>
        </div>
      )}

      {infoMsg && <p className="text-[11.5px] leading-relaxed text-brand">{infoMsg}</p>}
      {errorMsg && <p className="text-[11.5px] font-medium text-vermilion">{errorMsg}</p>}
    </div>
  );
}
