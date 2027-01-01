import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarCheck, Camera, QrCode } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { toast } from 'sonner';
import { fetchCurrentMember, fetchGymContact } from '../lib/member';
import { formatSupabaseError, supabase } from '../lib/supabase';
import { openWhatsApp } from '../utils/whatsapp';

interface AttendanceCheckIn {
  checked_in_at: string;
  attendance_date: string;
}

type AttendanceFeedback = {
  kind: 'success' | 'info' | 'error';
  message: string;
  renew?: boolean;
};

function todayInGymTimezone() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function formatAttendanceDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(`${date}T00:00:00+05:30`));
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CAMERA_BLOCKED_MESSAGE =
  'Camera access is blocked. Please open this app in Chrome or Safari, or ask the front desk to mark your attendance.';
const INVALID_QR_MESSAGE = 'Invalid gym QR code. Please scan the official QR at the gym desk.';
const LOCATION_PERMISSION_MESSAGE =
  'Location permission was denied. Turn on Location for this site or ask the front desk for manual check-in.';
const LOCATION_UNAVAILABLE_MESSAGE =
  'Location could not be verified. Turn on device Location and precise location, then try again or ask the front desk for manual check-in.';

export default function Attendance() {
  const [memberId, setMemberId] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState<AttendanceCheckIn | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerStarting, setScannerStarting] = useState(false);
  const [requireLocation, setRequireLocation] = useState(false);
  const [locationRadius, setLocationRadius] = useState(100);
  const [gymWhatsapp, setGymWhatsapp] = useState('');
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [locationChecking, setLocationChecking] = useState(false);
  const [feedback, setFeedback] = useState<AttendanceFeedback | null>(null);
  const processingRef = useRef(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const locationRequestRef = useRef(0);
  const lastRejectedCodeRef = useRef<string | null>(null);
  const today = todayInGymTimezone();

  useEffect(() => {
    let active = true;

    const loadTodayCheckIn = async () => {
      try {
        const [member, gym] = await Promise.all([fetchCurrentMember(), fetchGymContact()]);
        if (!active) return;
        setRequireLocation(gym.require_location_for_qr);
        setLocationRadius(gym.check_in_radius_meters);
        setGymWhatsapp(gym.whatsapp || gym.phone);
        if (!member) {
          setFeedback({
            kind: 'error',
            message: 'Your account is not linked to a gym membership yet. Please contact the front desk.',
          });
          return;
        }
        setMemberId(member.id);

        const { data, error } = await supabase
          .from('attendance')
          .select('attendance_date, checked_in_at')
          .eq('member_id', member.id)
          .eq('attendance_date', today)
          .maybeSingle();

        if (error) {
          toast.error(formatSupabaseError(error));
          return;
        }
        if (active && data) setCheckIn(data as AttendanceCheckIn);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to load today’s attendance');
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadTodayCheckIn();
    return () => {
      active = false;
    };
  }, [today]);

  const markAttendance = useCallback(
    async (token: string, location?: GeolocationCoordinates): Promise<boolean> => {
      setProcessing(true);
      try {
        const { data, error } = await supabase.rpc('mark_attendance', {
          input_token: token,
          user_lat: location?.latitude ?? null,
          user_lng: location?.longitude ?? null,
        });
        if (error) {
          const message = error.message || formatSupabaseError(error);
          const renew = message.includes('Your membership has expired');
          setFeedback({
            kind: 'error',
            message,
            renew,
          });
          toast.error(message);
          return false;
        }

        const result = Array.isArray(data) ? data[0] : data;
        if (!result?.checked_in_at) throw new Error('The attendance response was incomplete.');

        const alreadyMarked = result.status === 'already_marked';
        setCheckIn({ checked_in_at: result.checked_in_at, attendance_date: today });
        setFeedback({
          kind: alreadyMarked ? 'info' : 'success',
          message: alreadyMarked
            ? 'Attendance already marked for today!'
            : 'Attendance marked successfully!',
        });
        if (alreadyMarked) toast.info('Attendance already marked for today!');
        else toast.success('Attendance marked successfully!');
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to mark attendance';
        setFeedback({ kind: 'error', message });
        toast.error(message);
        return false;
      } finally {
        setProcessing(false);
      }
    },
    [today]
  );

  const requestLocationAndCheckIn = useCallback(
    (token: string) => {
      setPendingToken(token);
      setFeedback(null);
      if (!navigator.geolocation?.getCurrentPosition) {
        setFeedback({ kind: 'error', message: LOCATION_UNAVAILABLE_MESSAGE });
        toast.error(LOCATION_UNAVAILABLE_MESSAGE);
        return;
      }

      const requestId = ++locationRequestRef.current;
      setLocationChecking(true);
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (requestId !== locationRequestRef.current) return;
          setPendingToken(null);
          setLocationChecking(false);
          void markAttendance(token, coords).then((marked) => {
            if (!marked) processingRef.current = false;
          });
        },
        (error) => {
          if (requestId !== locationRequestRef.current) return;
          setLocationChecking(false);
          const message =
            error.code === 1 ? LOCATION_PERMISSION_MESSAGE : LOCATION_UNAVAILABLE_MESSAGE;
          setFeedback({ kind: 'error', message });
          toast.error(message);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    },
    [markAttendance]
  );

  useEffect(() => {
    if (!scannerOpen || loading || !memberId || checkIn) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setFeedback({ kind: 'error', message: CAMERA_BLOCKED_MESSAGE });
      setScannerStarting(false);
      setScannerOpen(false);
      return;
    }

    const scanner = new Html5Qrcode('attendance-qr-reader');
    scannerRef.current = scanner;
    let scannerActive = true;
    let scannerStarted = false;

    const startPromise = scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          if (processingRef.current) return;
          const token = decodedText.trim();
          if (!UUID_PATTERN.test(token)) {
            if (lastRejectedCodeRef.current !== token) {
              lastRejectedCodeRef.current = token;
              toast.error(INVALID_QR_MESSAGE);
            }
            return;
          }

          lastRejectedCodeRef.current = null;
          processingRef.current = true;
          scanner.pause(true);
          if (requireLocation) {
            requestLocationAndCheckIn(token);
            return;
          }

          void markAttendance(token).then((marked) => {
            if (!marked && scannerActive) processingRef.current = false;
          });
        },
        () => undefined
      )
      .then(() => {
        scannerStarted = true;
        if (scannerActive) setScannerStarting(false);
      })
      .catch(() => {
        if (!scannerActive) return;
        setFeedback({ kind: 'error', message: CAMERA_BLOCKED_MESSAGE });
        toast.error(CAMERA_BLOCKED_MESSAGE);
        setScannerStarting(false);
        setScannerOpen(false);
      });

    return () => {
      scannerActive = false;
      scannerRef.current = null;
      void startPromise
        .then(async () => {
          if (scannerStarted) await scanner.stop();
          scanner.clear();
        })
        .catch((error: unknown) => {
          console.error('Failed to stop attendance QR scanner:', error);
        });
    };
  }, [checkIn, loading, markAttendance, memberId, requestLocationAndCheckIn, requireLocation, scannerOpen]);

  const cancelLocationCheck = () => {
    locationRequestRef.current += 1;
    setPendingToken(null);
    setLocationChecking(false);
    processingRef.current = false;
    scannerRef.current?.resume();
  };

  const resumeScanner = () => {
    setFeedback(null);
    processingRef.current = false;
    scannerRef.current?.resume();
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 pb-24 sm:p-6 lg:pb-10 lg:p-8">
      <div className="pt-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <CalendarCheck className="h-6 w-6 text-emerald-400" />
          Gym Attendance
        </h1>
        <p className="mt-1 text-sm text-zinc-400">Scan your gym’s attendance QR code to check in.</p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            feedback.kind === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : feedback.kind === 'info'
              ? 'border-sky-500/30 bg-sky-500/10 text-sky-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <p>{feedback.message}</p>
          {feedback.renew && gymWhatsapp && (
            <button
              type="button"
              onClick={() => openWhatsApp(gymWhatsapp, 'Hi, my gym membership has expired. I would like to renew.')}
              className="mt-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Renew via WhatsApp
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-400">
          Checking today’s attendance...
        </div>
      ) : !memberId ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-400">
          Your account is not linked to a gym membership yet. Please contact the front desk.
        </div>
      ) : checkIn ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
          <CalendarCheck className="mx-auto mb-3 h-10 w-10 text-emerald-400" />
          <h2 className="text-lg font-semibold">You’re checked in</h2>
          <p className="mt-1 text-sm text-zinc-300">
            Date: {formatAttendanceDate(checkIn.attendance_date)} · Time:{' '}
            {new Date(checkIn.checked_in_at).toLocaleTimeString('en-IN', {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
              timeZone: 'Asia/Kolkata',
            })}
          </p>
          <p className="mt-2 text-xs text-zinc-400">Attendance can be marked once per day.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <QrCode className="h-5 w-5 text-emerald-400" />
            <h2 className="text-sm font-semibold">Scan attendance QR</h2>
          </div>
          {requireLocation && !scannerOpen && (
            <p className="mb-4 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-200">
              Your location is checked once to confirm you are within {locationRadius}m of the gym and is not stored.
            </p>
          )}
          {scannerOpen ? (
            <>
              <div
                id="attendance-qr-reader"
                className="mx-auto w-full max-w-xl overflow-hidden rounded-xl bg-zinc-950 text-zinc-100"
              />
              {pendingToken ? (
                <div className="mt-4 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4">
                  <p className="text-sm text-sky-200">
                    Your location is checked once to confirm you are within {locationRadius}m of the gym and is not stored.
                  </p>
                  {!locationChecking && (
                    <p className="mt-2 text-sm text-zinc-200">
                      {feedback?.message ?? 'Allow location access to complete check-in.'}
                    </p>
                  )}
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => requestLocationAndCheckIn(pendingToken)}
                      disabled={locationChecking}
                      className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {locationChecking ? 'Checking location...' : 'Try Location Again'}
                    </button>
                    <button
                      type="button"
                      onClick={cancelLocationCheck}
                      className="rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    locationRequestRef.current += 1;
                    setPendingToken(null);
                    processingRef.current = false;
                    setScannerOpen(false);
                  }}
                  className="mt-4 w-full rounded-xl border border-zinc-700 px-4 py-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                >
                  Stop scanning
                </button>
              )}
              {!pendingToken && feedback?.kind === 'error' && !processing && (
                <button
                  type="button"
                  onClick={resumeScanner}
                  className="mt-3 w-full rounded-xl bg-slate-800 px-4 py-3 text-sm font-semibold text-zinc-100 transition-colors hover:bg-slate-700"
                >
                  Scan Again
                </button>
              )}
              <p className="mt-4 text-center text-xs text-zinc-500">
                {processing
                  ? 'Marking your attendance...'
                  : scannerStarting
                  ? 'Starting camera...'
                  : pendingToken
                  ? locationChecking
                    ? 'Checking your location once...'
                    : 'Your camera is paused while you retry location verification.'
                  : 'Point your camera at the QR displayed by your gym.'}
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                if (!navigator.mediaDevices?.getUserMedia) {
                  setFeedback({ kind: 'error', message: CAMERA_BLOCKED_MESSAGE });
                  toast.error(CAMERA_BLOCKED_MESSAGE);
                  return;
                }
                setScannerStarting(true);
                setScannerOpen(true);
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              <Camera className="h-4 w-4" />
              Scan QR to Check In
            </button>
          )}
        </div>
      )}
    </div>
  );
}
