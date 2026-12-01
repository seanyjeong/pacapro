'use client';

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Trophy, Loader2, AlertCircle } from 'lucide-react';
import { seasonsApi } from '@/lib/api/seasons';
import axios from 'axios';
import type { Season, StudentSeason, ProRatedPreview, RefundPreviewResponse } from '@/lib/types/season';
import { RefundModal } from '@/components/refund/refund-modal';
import { StudentSeasonCancelDialog } from './student-season-cancel-dialog';
import { StudentSeasonHistoryCard } from './student-season-history-card';
import { StudentSeasonEditModal, StudentSeasonEnrollModal } from './student-season-modals';
import { getKoreaDateText } from '@/lib/utils/lifecycle-billing';
import { apiErrorMessage } from '@/features/pay-rules/pay-rule-utils';

const EMPTY_EDIT_DATA = {
  registration_date: '',
  season_fee: 0,
  discount_amount: 0,
  discount_reason: '',
};

interface StudentSeasonsProps {
  studentId: number;
  studentType: 'exam' | 'adult';
  branchId?: number | null; // 학생 지점. 다른 지점 시즌은 등록 후보에서 뺀다
  onEnrolled?: () => void; // 등록 뒤 학생 정보 다시 읽기(예비생은 재원이 된다)
}

export function StudentSeasonsComponent({ studentId, studentType, branchId = null, onEnrolled }: StudentSeasonsProps) {
  const [enrollments, setEnrollments] = useState<StudentSeason[]>([]);
  const [activeSeasons, setActiveSeasons] = useState<Season[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [selectedSeasonId, setSelectedSeasonId] = useState<number | null>(null);
  const [isContinuous, setIsContinuous] = useState(false);
  const [registrationDate, setRegistrationDate] = useState<string>(getKoreaDateText());
  const [seasonFee, setSeasonFee] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [preview, setPreview] = useState<ProRatedPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editingEnrollment, setEditingEnrollment] = useState<StudentSeason | null>(null);
  const [editData, setEditData] = useState(EMPTY_EDIT_DATA);
  const [editOriginal, setEditOriginal] = useState(EMPTY_EDIT_DATA);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundPreview, setRefundPreview] = useState<RefundPreviewResponse | null>(null);
  const [selectedEnrollmentForRefund, setSelectedEnrollmentForRefund] = useState<StudentSeason | null>(null);
  const [refundLoading, setRefundLoading] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<StudentSeason | null>(null);
  const [canceling, setCanceling] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [enrollmentsData, seasonsData] = await Promise.all([
        seasonsApi.getStudentSeasonHistory(studentId),
        seasonsApi.getRegisterableSeasons(),
      ]);

      setEnrollments(enrollmentsData);
      setActiveSeasons(seasonsData);
    } catch (err) {
      console.warn('시즌 정보를 불러오지 못했습니다.', err);
      setError('시즌 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  // 연속등록 기준 — 다른 시즌의 가장 최근 등록 (이력은 등록일 최신순)
  const previousEnrollment = enrollments.find(e => e.season_id !== selectedSeasonId);

  const loadPreview = useCallback(async () => {
    if (!selectedSeasonId) return;

    try {
      setPreviewLoading(true);
      setPreviewError(null);
      const previewData = await seasonsApi.getProRatedPreview(
        selectedSeasonId,
        studentId,
        isContinuous,
        isContinuous ? previousEnrollment?.season_id : undefined,
        registrationDate,  // 시즌 중간 합류 일할계산을 위한 등록일
        seasonFee,
        discountAmount
      );
      setPreview(previewData);
    } catch (err: unknown) {
      console.warn('시즌 등록 미리보기를 불러오지 못했습니다.', err);
      setPreview(null);
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 409) {
          setPreviewError('이미 이 시즌에 등록되어 있습니다.');
        } else {
          setPreviewError('일할 금액을 미리 계산하지 못했습니다. 잠시 후 다시 시도해주세요.');
        }
      } else {
        setPreviewError('일할 금액을 미리 계산하지 못했습니다. 잠시 후 다시 시도해주세요.');
      }
    } finally {
      setPreviewLoading(false);
    }
  }, [selectedSeasonId, previousEnrollment?.season_id, studentId, isContinuous, registrationDate, seasonFee, discountAmount]);

  useEffect(() => {
    if (studentType === 'adult') return;
    loadData();
  }, [loadData, studentType]);

  useEffect(() => {
    if (studentType === 'adult') return;
    if (!selectedSeasonId || !showEnrollModal) return;
    // 금액을 입력하는 동안 매 글자마다 계산하지 않도록 잠깐 기다린다
    const timer = setTimeout(loadPreview, 300);
    return () => clearTimeout(timer);
  }, [loadPreview, selectedSeasonId, showEnrollModal, studentType]);

  if (studentType === 'adult') {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <Trophy className="w-12 h-12 text-muted-foreground/60 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-2">시즌 등록 대상이 아닙니다</h3>
          <p className="text-muted-foreground">
            성인/공무원 학생은 시즌 시스템 대신 연중 월회비로 관리됩니다.
          </p>
        </CardContent>
      </Card>
    );
  }

  const handleEnroll = async () => {
    if (!selectedSeasonId) return;

    try {
      setEnrolling(true);

      // season_fee 는 일할·할인 전 이 학생 시즌비 — 일할·연속등록 할인·직접 할인은 서버가 미리보기와 같은 계산으로 적용한다
      await seasonsApi.enrollStudent(selectedSeasonId, {
        student_id: studentId,
        season_fee: seasonFee,
        discount_amount: discountAmount,
        registration_date: registrationDate,  // 시즌 중간 합류를 위한 등록일
        is_continuous: isContinuous,
        previous_season_id: isContinuous ? previousEnrollment?.season_id : undefined,
      }, { suppressErrorToast: true });

      toast.success('시즌 등록이 완료되었습니다.');
      closeEnrollModal();
      loadData();
      onEnrolled?.();
    } catch (err: unknown) {
      console.warn('시즌 등록에 실패했습니다.', err);
      toast.error(apiErrorMessage(err, '시즌 등록을 완료하지 못했습니다. 잠시 후 다시 시도해주세요.'));
    } finally {
      setEnrolling(false);
    }
  };

  const changeSelectedSeason = (seasonId: number | null) => {
    const season = activeSeasons.find(s => s.id === seasonId);
    setSelectedSeasonId(seasonId);
    setSeasonFee(season ? parseFloat(season.default_season_fee) || 0 : 0);
    setDiscountAmount(0);
  };

  const closeEnrollModal = () => {
    setShowEnrollModal(false);
    setSelectedSeasonId(null);
    setIsContinuous(false);
    setRegistrationDate(getKoreaDateText());
    setSeasonFee(0);
    setDiscountAmount(0);
    setPreview(null);
    setPreviewError(null);
  };

  const handleEditClick = (enrollment: StudentSeason) => {
    // 시즌비는 일할·할인 전 이 학생 시즌비(청구의 기본 금액), 할인은 직접 할인만 — 연속등록 할인은 서버가 다시 계산한다
    const original = {
      registration_date: enrollment.registration_date || '',
      season_fee: parseFloat(String(enrollment.season_base_fee ?? '')) || parseFloat(String(enrollment.default_season_fee ?? '')) || 0,
      discount_amount: enrollment.discount_type === 'manual' ? parseFloat(String(enrollment.discount_amount)) || 0 : 0,
      discount_reason: enrollment.discount_reason || '',
    };
    setEditError(null);
    setEditingEnrollment(enrollment);
    setEditData(original);
    setEditOriginal(original);
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    if (!editingEnrollment) return;

    try {
      setSaving(true);
      setEditError(null);
      // 바꾼 값만 보낸다 — 안 바꾼 값은 서버가 지금 값 그대로 다시 계산한다
      const changed = <K extends keyof typeof editData>(key: K) =>
        editData[key] !== editOriginal[key] ? editData[key] : undefined;
      const changes = {
        registration_date: editData.registration_date ? changed('registration_date') : undefined,
        season_fee: changed('season_fee'),
        discount_amount: changed('discount_amount'),
        discount_reason: changed('discount_reason'),
      };
      if (Object.values(changes).every(value => value === undefined)) {
        setShowEditModal(false);
        setEditingEnrollment(null);
        return;
      }
      const { enrollment } = await seasonsApi.updateEnrollment(editingEnrollment.id, changes, { suppressErrorToast: true });

      toast.success('시즌 등록 정보가 수정되었습니다.', {
        description: `청구 금액 ${Math.floor(parseFloat(String(enrollment.season_fee)) || 0).toLocaleString()}원`,
      });
      setShowEditModal(false);
      setEditingEnrollment(null);
      loadData();
    } catch (err: unknown) {
      console.warn('시즌 등록 정보 수정에 실패했습니다.', err);
      setEditError(axios.isAxiosError(err) && err.response?.status === 409
        ? err.response.data?.message
        : '시즌 등록 정보를 수정하지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRefundModal = async (enrollment: StudentSeason) => {
    try {
      setRefundLoading(true);
      setSelectedEnrollmentForRefund(enrollment);
      const today = getKoreaDateText();
      const preview = await seasonsApi.getRefundPreview(enrollment.id, today, false);
      setRefundPreview(preview);
      setRefundModalOpen(true);
    } catch (err) {
      console.warn('시즌 환불 미리보기를 불러오지 못했습니다.', err);
      setSelectedEnrollmentForRefund(null);
      toast.error('환불 금액을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setRefundLoading(false);
    }
  };

  const handleConfirmRefund = async (includeVat: boolean, finalAmount: number) => {
    if (!selectedEnrollmentForRefund) return;

    try {
      const today = getKoreaDateText();
      await seasonsApi.cancelEnrollmentWithRefund(
        selectedEnrollmentForRefund.id,
        today,
        includeVat,
        finalAmount
      );
      toast.success('환불 처리가 완료되었습니다.');
      setRefundModalOpen(false);
      setRefundPreview(null);
      setSelectedEnrollmentForRefund(null);
      loadData();
    } catch (err) {
      console.warn('시즌 환불 처리에 실패했습니다.', err);
      toast.error('환불 처리를 완료하지 못했습니다. 잠시 후 다시 시도해주세요.');
    }
  };

  const handleRequestCancelEnrollment = (enrollment: StudentSeason) => {
    setCancelTarget(enrollment);
  };

  const handleConfirmCancelEnrollment = async () => {
    if (!cancelTarget) return;

    try {
      setCanceling(true);
      await seasonsApi.cancelEnrollment(cancelTarget.season_id, studentId);
      toast.success('시즌 등록이 취소되었습니다.');
      setCancelTarget(null);
      loadData();
    } catch (err) {
      console.warn('시즌 등록 취소에 실패했습니다.', err);
      toast.error('시즌 등록을 취소하지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setCanceling(false);
    }
  };

  // 졸업·퇴원으로 끝난(취소된) 등록은 다시 등록할 수 있다
  const enrolledSeasonIds = new Set(enrollments.filter(e => e.status !== 'cancelled').map(e => e.season_id));
  const availableSeasons = activeSeasons.filter(s => !enrolledSeasonIds.has(s.id) && (!s.branch_id || s.branch_id === branchId));

  if (loading) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">시즌 정보 로딩 중...</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-2">데이터 로드 실패</h3>
          <p className="text-muted-foreground mb-4">{error}</p>
          <Button onClick={loadData}>다시 시도</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <StudentSeasonHistoryCard
        availableSeasonCount={availableSeasons.length}
        enrollments={enrollments}
        refundLoading={refundLoading}
        selectedEnrollmentForRefund={selectedEnrollmentForRefund}
        onCancel={handleRequestCancelEnrollment}
        onEdit={handleEditClick}
        onOpenEnroll={() => setShowEnrollModal(true)}
        onRefund={handleOpenRefundModal}
      />

      {showEditModal && editingEnrollment && (
        <StudentSeasonEditModal
          editingEnrollment={editingEnrollment}
          editData={editData}
          saving={saving}
          errorMessage={editError}
          onClose={() => {
            setShowEditModal(false);
            setEditingEnrollment(null);
            setEditError(null);
          }}
          onSave={handleSaveEdit}
          onEditDataChange={setEditData}
        />
      )}

      {showEnrollModal && (
        <StudentSeasonEnrollModal
          availableSeasons={availableSeasons}
          enrollments={enrollments}
          selectedSeasonId={selectedSeasonId}
          registrationDate={registrationDate}
          isContinuous={isContinuous}
          seasonFee={seasonFee}
          discountAmount={discountAmount}
          preview={preview}
          previewLoading={previewLoading}
          previewError={previewError}
          enrolling={enrolling}
          onSeasonChange={changeSelectedSeason}
          onRegistrationDateChange={setRegistrationDate}
          onContinuousChange={setIsContinuous}
          onSeasonFeeChange={setSeasonFee}
          onDiscountChange={setDiscountAmount}
          onClose={closeEnrollModal}
          onEnroll={handleEnroll}
        />
      )}

      {refundPreview && (
        <RefundModal
          isOpen={refundModalOpen}
          onClose={() => {
            setRefundModalOpen(false);
            setRefundPreview(null);
            setSelectedEnrollmentForRefund(null);
          }}
          enrollment={refundPreview.enrollment}
          cancellationDate={refundPreview.cancellation_date}
          refund={refundPreview.refund}
          academy={refundPreview.academy}
          onConfirm={handleConfirmRefund}
        />
      )}

      <StudentSeasonCancelDialog
        busy={canceling}
        enrollment={cancelTarget}
        open={cancelTarget !== null}
        onConfirm={handleConfirmCancelEnrollment}
        onOpenChange={(open) => {
          if (!open && !canceling) setCancelTarget(null);
        }}
      />
    </div>
  );
}
