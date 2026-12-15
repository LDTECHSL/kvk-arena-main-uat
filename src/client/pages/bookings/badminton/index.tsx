
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  CheckCircle2,
  CreditCard,
  House,
  Users,
  Star,
  X,
  Clock3,
  ChevronRight,
  ShieldCheck,
  Sparkles,
  CircleCheck,
  Info,
  Landmark,
  AlertTriangle,
} from "lucide-react";
import { getCourts } from "@/services/court-api";
import { getEnv } from "@/env";
import { bookingSlots, confirmBooking, createBadmintonMultiPayment, createPublicSlipBooking, type PublicSlipBooking } from "@/services/booking-api";
import { getNextWorkingDays } from "@/services/holidays-api";
import { getCourtSlotsAvailability } from "@/services/court-slot-api";
import { startPayHereCheckout } from "@/services/payhere";
import Alert from "@/components/alert";
import { createPortal } from "react-dom";

type CourtCard = {
  id: string;
  name: string;
  price: number;
  status: number;
  features: string[];
};

type BookingDay = {
  fullDate: string;
  day: string;
  date: number;
  month: string;
  isToday: boolean;
};

type CourtSlot = {
  id: string;
  courtId: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
  isBooked: boolean;
  price: number;
  label: string;
  available: boolean;
};

type SelectedSlotDetail = {
  courtId: string;
  courtName: string;
  slotId: string;
  slotIndex: number;
  label: string;
  price: number;
};

const formatSlotLabel = (startTime: string, endTime: string) => {
  const formatTime = (time: string) => {
    const [hoursText, minutesText] = time.split(":");
    const hoursNumber = Number(hoursText);
    const minutes = minutesText ?? "00";

    const period = hoursNumber >= 12 ? "PM" : "AM";
    const displayHours =
      hoursNumber % 12 === 0 ? 12 : hoursNumber % 12;

    return `${displayHours.toString().padStart(2, "0")}:${minutes} ${period}`;
  };

  return `${formatTime(startTime)} - ${formatTime(endTime)}`;
};

const toDateOnlyString = (date: Date) =>
  date.toISOString().split("T")[0];

const DAY_MS = 24 * 60 * 60 * 1000;

const formatBookingDay = (fullDate: string, today: string): BookingDay => {
  const date = new Date(fullDate);
  return {
    fullDate,
    day: date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
    date: date.getUTCDate(),
    month: date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
    isToday: fullDate === today,
  };
};

const HOLD_DURATION_SECONDS = 7 * 60;

const formatCountdown = (totalSeconds: number) => {
  const clamped = Math.max(0, totalSeconds);
  const minutes = Math.floor(clamped / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (clamped % 60).toString().padStart(2, "0");

  return `${minutes}:${seconds}`;
};

export default function BadmintonBookings() {
  const { IS_PAYMENT_GATEWAY_ENABLED: paymentGateway, BADMINTON_BOOKING_START_DATE } = getEnv();
  const gatewayEnabled = paymentGateway === true || paymentGateway === "true";
  const [courts, setCourts] = useState<CourtCard[]>([]);
  const [workingDays, setWorkingDays] = useState<BookingDay[]>([]);
  const [courtSlots, setCourtSlots] = useState<
    Record<string, CourtSlot[]>
  >({});
  const [selectedDate, setSelectedDate] = useState(0);

  const [selectedSlotsByCourt, setSelectedSlotsByCourt] = useState<
    Record<string, number[]>
  >({});

  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [isCloseConfirmOpen, setIsCloseConfirmOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNameError, setCustomerNameError] = useState("");
  const [customerPhoneError, setCustomerPhoneError] = useState("");
  const [holdIds, setHoldIds] = useState<string[]>([]);
  const [holdExpiresAt, setHoldExpiresAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(HOLD_DURATION_SECONDS);

  const [loading, setLoading] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"bank" | "gateway">("bank");
  const [bookingResult, setBookingResult] = useState<PublicSlipBooking | null>(null);

  const [pageAlert, setPageAlert] = useState<{
    visible: boolean;
    variant?: "success" | "error" | "warning" | "info";
    title?: string;
    description?: string;
  }>({
    visible: false,
  });

  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Colombo" });
  const firstBookingDate =
    /^\d{4}-\d{2}-\d{2}$/.test(BADMINTON_BOOKING_START_DATE) && BADMINTON_BOOKING_START_DATE > today
      ? BADMINTON_BOOKING_START_DATE
      : today;

  const startDate = toDateOnlyString(new Date(Date.parse(firstBookingDate) - DAY_MS));

  const fallbackDays = useMemo<BookingDay[]>(() =>
    Array.from({ length: 7 }, (_, index) => {
      const date = new Date(Date.parse(firstBookingDate) + index * DAY_MS);
      return formatBookingDay(toDateOnlyString(date), today);
    }),
  [firstBookingDate, today]);

  const displayedDays =
    workingDays.length > 0 ? workingDays : fallbackDays;

  /* -------------------------------------------------------------------------- */
  /* Working days                                                               */
  /* -------------------------------------------------------------------------- */

  useEffect(() => {
    const fetchWorkingDays = async () => {
      try {
        const res = await getNextWorkingDays(startDate, 7);

        const formattedDates = res
          .map((value: string) => value.slice(0, 10))
          .filter((date: string) => date >= firstBookingDate)
          .map((date: string) => formatBookingDay(date, today));

        setWorkingDays(formattedDates);
      } catch (error) {
        console.error(error);
      }
    };

    fetchWorkingDays();
  }, [firstBookingDate, startDate, today]);

  /* -------------------------------------------------------------------------- */
  /* Courts                                                                     */
  /* -------------------------------------------------------------------------- */

  useEffect(() => {
    const handleGetCourts = async () => {
      try {
        const response = await getCourts();

        const mappedCourts = response.map((court: any) => ({
          id: court.id,
          name: court.name,
          price: court.pricePerSlot,
          status: court.status,
          features: [
            "Indoor Court",
            "Clean Environment",
            "Online Booking",
          ],
        }));

        setCourts(mappedCourts);
      } catch (error) {
        console.error("Error fetching courts:", error);
      }
    };

    handleGetCourts();
  }, []);

  /* -------------------------------------------------------------------------- */
  /* Court availability                                                         */
  /* -------------------------------------------------------------------------- */

  useEffect(() => {
    const fetchCourtSlots = async () => {
      if (
        courts.length === 0 ||
        displayedDays.length === 0
      ) {
        return;
      }

      const selectedDateString =
        displayedDays[selectedDate]?.fullDate;

      if (!selectedDateString) {
        return;
      }

      try {
        const response = await Promise.all(
          courts.map(async (court) => {
            const slots = await getCourtSlotsAvailability(
              court.id,
              selectedDateString
            );

            const formattedSlots = (
              Array.isArray(slots) ? slots : []
            ).map((slot: any) => ({
              id: slot.id,
              courtId: slot.courtId,
              startTime: slot.startTime,
              endTime: slot.endTime,
              isActive: slot.isActive,
              isBooked: slot.isBooked,
              price: slot.price,
              label: formatSlotLabel(
                slot.startTime,
                slot.endTime
              ),
              available:
                slot.isActive && !slot.isBooked,
            }));

            return [court.id, formattedSlots] as const;
          })
        );

        setCourtSlots(
          Object.fromEntries(response)
        );
      } catch (error) {
        console.error(
          "Error fetching court slots availability:",
          error
        );
      }
    };

    fetchCourtSlots();
  }, [courts, displayedDays, selectedDate]);

  /* -------------------------------------------------------------------------- */
  /* Reset selection when date changes                                          */
  /* -------------------------------------------------------------------------- */

  useEffect(() => {
    setSelectedSlotsByCourt({});
  }, [selectedDate]);

  /* -------------------------------------------------------------------------- */
  /* Hold countdown                                                             */
  /* -------------------------------------------------------------------------- */

  useEffect(() => {
    if (!isBookingModalOpen || !holdExpiresAt) return;

    const updateRemaining = () => {
      const secondsLeft = Math.max(
        0,
        Math.round((holdExpiresAt - Date.now()) / 1000)
      );
      setRemainingSeconds(secondsLeft);
      return secondsLeft;
    };

    if (updateRemaining() <= 0) {
      window.location.reload();
      return;
    }

    const interval = window.setInterval(() => {
      if (updateRemaining() <= 0) {
        window.clearInterval(interval);
        window.location.reload();
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [isBookingModalOpen, holdExpiresAt]);

  /* -------------------------------------------------------------------------- */
  /* Past slot                                                                  */
  /* -------------------------------------------------------------------------- */

  const isPastSlot = (
    slotTime: string,
    selectedDateIndex: number
  ) => {
    if (!displayedDays[selectedDateIndex]?.isToday) return false;

    const startTime = slotTime.split(" - ")[0];

    const slotDate = new Date();

    const [time, period] = startTime.split(" ");

    let [hours, minutes] = time
      .split(":")
      .map(Number);

    if (period === "PM" && hours !== 12) {
      hours += 12;
    }

    if (period === "AM" && hours === 12) {
      hours = 0;
    }

    slotDate.setHours(hours, minutes, 0, 0);

    return slotDate.getTime() < new Date().getTime();
  };

  /* -------------------------------------------------------------------------- */
  /* Close modal                                                                */
  /* -------------------------------------------------------------------------- */

  const requestCloseBookingModal = () => {
    setIsCloseConfirmOpen(true);
  };

  const cancelCloseBookingModal = () => {
    setIsCloseConfirmOpen(false);
  };

  const confirmCloseBookingModal = async () => {
    if (remainingSeconds <= 0) {
      window.location.reload();
      return;
    }

    setIsCloseConfirmOpen(false);
    setIsBookingModalOpen(false);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerPhoneError("");
    setHoldIds([]);
    setHoldExpiresAt(null);
    setSelectedSlotsByCourt({});

    setPageAlert({
      visible: true,
      variant: "warning",
      title: "Slots still on hold",
      description:
        "Your selected slots are still reserved for a few more minutes. If you don't complete the booking, they will automatically become available again once the 7-minute hold expires.",
    });

    await refreshSelectedDateSlots();
  };

  /* -------------------------------------------------------------------------- */
  /* Refresh availability                                                       */
  /* -------------------------------------------------------------------------- */

  const refreshSelectedDateSlots = async () => {
    const selectedDateString =
      displayedDays[selectedDate]?.fullDate;

    if (!selectedDateString) return;

    try {
      await Promise.all(
        courts.map(async (court) => {
          const slots =
            await getCourtSlotsAvailability(
              court.id,
              selectedDateString
            );

          const formattedSlots = (
            Array.isArray(slots) ? slots : []
          ).map((slot: any) => ({
            id: slot.id,
            courtId: slot.courtId,
            startTime: slot.startTime,
            endTime: slot.endTime,
            isActive: slot.isActive,
            isBooked: slot.isBooked,
            price: slot.price,
            label: formatSlotLabel(
              slot.startTime,
              slot.endTime
            ),
            available:
              slot.isActive && !slot.isBooked,
          }));

          setCourtSlots((prev) => ({
            ...prev,
            [court.id]: formattedSlots,
          }));
        })
      );
    } catch (error) {
      console.error(
        "Error refreshing court availability:",
        error
      );
    }
  };

  /* -------------------------------------------------------------------------- */
  /* Booking hold                                                               */
  /* -------------------------------------------------------------------------- */

  const handleBookingMultipleSlots = async () => {
    if (selectedSlotDetails.length === 0) {
      setPageAlert({
        visible: true,
        variant: "warning",
        title: "No slots selected",
        description:
          "Please select at least one slot before continuing.",
      });

      return;
    }

    setLoading(true);

    try {
      const requestBody = {
        bookings: selectedSlotDetails.map((slot) => ({
          courtId: slot.courtId,
          courtSlotId: slot.slotId,
          bookingDate:
            selectedDateInfo.fullDate.split("T")[0],
        })),
        totalAmount: total,
        paymentTypes: 1,
      };

      const holdResponse =
        await bookingSlots(requestBody);

      const holdItems =
        holdResponse?.additionalData?.response ??
        holdResponse?.response ??
        holdResponse ??
        [];

      const holdIds = Array.isArray(holdItems)
        ? holdItems
            .map(
              (item: any) =>
                item?.holdId ?? item?.id
            )
            .filter(Boolean)
        : [];

      if (holdIds.length === 0) {
        throw new Error(
          "The booking service did not return any hold IDs."
        );
      }

      const firstExpiresAt = Array.isArray(holdItems)
        ? holdItems[0]?.expiresAt
        : null;

      const nowMs = new Date().getTime();
      const expiresAtMs = firstExpiresAt
        ? new Date(firstExpiresAt).getTime()
        : nowMs + HOLD_DURATION_SECONDS * 1000;

      setHoldIds(holdIds);
      setHoldExpiresAt(expiresAtMs);
      setRemainingSeconds(
        Math.max(0, Math.round((expiresAtMs - nowMs) / 1000))
      );
      setIsBookingModalOpen(true);
    } catch (error) {
      const message =
        (error as any)?.response?.data
          ?.message ||
        (error as any)?.message ||
        "Unable to complete the booking.";

      setPageAlert({
        visible: true,
        variant: "error",
        title: "Booking failed",
        description: message,
      });
    } finally {
      setLoading(false);
    }
  };

  /* -------------------------------------------------------------------------- */
  /* Confirm booking                                                            */
  /* -------------------------------------------------------------------------- */

  const handleConfirmBooking = async () => {
    if (
      !customerName.trim() ||
      !customerPhone.trim()
    ) {
      if (!customerName.trim()) {
        setCustomerNameError("Please enter the customer name.");
      }

      if (!customerPhone.trim()) {
        setCustomerPhoneError(
          "Please enter a mobile number starting with 07 and containing exactly 10 digits."
        );
      }

      setPageAlert({
        visible: true,
        variant: "warning",
        title: "Missing customer details",
        description:
          "Please enter the customer name and mobile number.",
      });

      return;
    }

    if (!/^07\d{8}$/.test(customerPhone)) {
      setCustomerPhoneError(
        "Please enter a valid mobile number starting with 07 and containing exactly 10 digits."
      );

      setPageAlert({
        visible: true,
        variant: "warning",
        title: "Invalid mobile number",
        description:
          "Please enter a valid mobile number starting with 07 and containing exactly 10 digits.",
      });

      return;
    }

    setCustomerNameError("");
    setCustomerPhoneError("");

    if (remainingSeconds <= 0 || holdIds.length === 0) {
      setPageAlert({
        visible: true,
        variant: "warning",
        title: "Booking hold expired",
        description:
          "Please select the slots again and proceed to payment.",
      });

      return;
    }

    setLoading(true);

    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();

    if (paymentMethod === "bank") {
      try {
        const result = await createPublicSlipBooking({
          holdIds,
          customerName: trimmedName,
          phoneNumber: trimmedPhone,
          expectedAmount: total,
        });

        // The 7 minute checkout hold is replaced by the longer bank transfer hold, so stop its timer.
        setHoldExpiresAt(null);
        setHoldIds([]);
        setIsBookingModalOpen(false);
        setBookingResult(result);
        setSelectedSlotsByCourt({});
        setCustomerName("");
        setCustomerPhone("");
      } catch (error) {
        setPageAlert({
          visible: true,
          variant: "error",
          title: "Booking failed",
          description:
            (error as any)?.response?.data?.message ||
            (error as any)?.message ||
            "Unable to complete the booking.",
        });
      } finally {
        setLoading(false);
        await refreshSelectedDateSlots();
      }
      return;
    }

    if (!gatewayEnabled) {
      setLoading(false);
      return;
    }

    const finalizeAfterPayment = async () => {
      try {
        await confirmBooking({
          holdIds,
          customerDetails: {
            customerName: trimmedName,
            phoneNumber: trimmedPhone,
            paymentType: 2,
          },
        });

        setPageAlert({
          visible: true,
          variant: "success",
          title: "Booking confirmed",
          description:
            "The badminton booking was confirmed successfully.",
        });

        setSelectedSlotsByCourt({});
        setIsBookingModalOpen(false);
        setCustomerName("");
        setCustomerPhone("");
        setHoldIds([]);
        setHoldExpiresAt(null);
      } catch (error) {
        const message =
          (error as any)?.response?.data
            ?.message ||
          (error as any)?.message ||
          "Unable to confirm the booking.";

        setPageAlert({
          visible: true,
          variant: "error",
          title: "Confirmation failed",
          description: message,
        });
      } finally {
        setLoading(false);

        setCustomerName("");
        setCustomerPhone("");
        setSelectedSlotsByCourt({});

        await refreshSelectedDateSlots();
      }
    };

    try {
      const paymentResponse = await createBadmintonMultiPayment({
        holdIds,
        customerName: trimmedName,
        phoneNumber: trimmedPhone,
      });

      console.log("[Badminton] payment creation response:", paymentResponse);

      const payment =
        paymentResponse?.additionalData?.response ??
        paymentResponse?.response ??
        paymentResponse;

      // Close our own full-screen modal before handing off to PayHere — having
      // two overlays open at once risks one burying the other (z-index conflict).
      setIsBookingModalOpen(false);

      startPayHereCheckout(
        {
          orderId: payment.orderId,
          merchantId: payment.merchantId,
          currency: payment.currency,
          amount: payment.amount,
          hash: payment.hash,
          items: "Badminton Court Booking",
          firstName: trimmedName,
          phone: trimmedPhone,
          notifyPath: "badminton/bookings/notify",
        },
        {
          onCompleted: () => {
            void finalizeAfterPayment();
          },
          onDismissed: () => {
            setLoading(false);
            setIsBookingModalOpen(true);
            setPageAlert({
              visible: true,
              variant: "warning",
              title: "Payment cancelled",
              description:
                "Your selected slots are still held for a few more minutes. Complete payment to confirm your booking.",
            });
          },
          onError: () => {
            setLoading(false);
            setIsBookingModalOpen(true);
            setPageAlert({
              visible: true,
              variant: "error",
              title: "Payment failed",
              description:
                "Something went wrong while processing your payment. Please try again.",
            });
          },
        },
      );

      // Hand off to the PayHere popup — turn off our own overlay so it isn't
      // hidden behind it while the customer completes payment.
      setLoading(false);
    } catch (error) {
      setLoading(false);
      setIsBookingModalOpen(true);

      const message =
        (error as any)?.response?.data?.message ||
        (error as any)?.message ||
        "Unable to initiate payment.";

      setPageAlert({
        visible: true,
        variant: "error",
        title: "Payment initiation failed",
        description: message,
      });
    }
  };

  /* -------------------------------------------------------------------------- */
  /* Slot selection                                                             */
  /* -------------------------------------------------------------------------- */

  const toggleSlot = (
    courtId: string,
    index: number
  ) => {
    const court = courts.find(
      (item) => item.id === courtId
    );

    const slots = courtSlots[courtId] ?? [];
    const slot = slots[index];

    if (
      !court ||
      court.status === 2 ||
      !slot ||
      !slot.available
    ) {
      return;
    }

    if (
      isPastSlot(
        slot.label,
        selectedDate
      )
    ) {
      return;
    }

    setSelectedSlotsByCourt(
      (currentSelections) => {
        const selectedForCourt =
          currentSelections[courtId] ?? [];

        if (
          selectedForCourt.includes(index)
        ) {
          const sorted = [
            ...selectedForCourt,
          ].sort((a, b) => a - b);

          const min = sorted[0];
          const max =
            sorted[sorted.length - 1];

          if (
            index !== min &&
            index !== max
          ) {
            return currentSelections;
          }

          const nextSelections =
            selectedForCourt.filter(
              (slotIndex) =>
                slotIndex !== index
            );

          if (
            nextSelections.length === 0
          ) {
            const nextSelectionsByCourt =
              {
                ...currentSelections,
              };

            delete nextSelectionsByCourt[
              courtId
            ];

            return nextSelectionsByCourt;
          }

          return {
            ...currentSelections,
            [courtId]: nextSelections,
          };
        }

        if (
          selectedForCourt.length === 0
        ) {
          return {
            ...currentSelections,
            [courtId]: [index],
          };
        }

        const sorted = [
          ...selectedForCourt,
        ].sort((a, b) => a - b);

        const min = sorted[0];
        const max =
          sorted[sorted.length - 1];

        const isAdjacent =
          index === min - 1 ||
          index === max + 1;

        if (!isAdjacent) {
          return currentSelections;
        }

        return {
          ...currentSelections,
          [courtId]: [
            ...selectedForCourt,
            index,
          ],
        };
      }
    );
  };

  /* -------------------------------------------------------------------------- */
  /* Selected details                                                           */
  /* -------------------------------------------------------------------------- */

  const selectedSlotDetails =
    useMemo<SelectedSlotDetail[]>(() => {
      return courts.flatMap((court) => {
        const selectedIndexes =
          selectedSlotsByCourt[court.id] ??
          [];

        const slots =
          courtSlots[court.id] ?? [];

        return selectedIndexes
          .slice()
          .sort((a, b) => a - b)
          .map((slotIndex) => {
            const slot = slots[slotIndex];

            if (!slot) {
              return null;
            }

            return {
              courtId: court.id,
              courtName: court.name,
              slotId: slot.id,
              slotIndex,
              label: slot.label,
              price:
                slot.price > 0
                  ? slot.price
                  : court.price,
            };
          })
          .filter(
            (
              item
            ): item is SelectedSlotDetail =>
              item !== null
          );
      });
    }, [
      courts,
      courtSlots,
      selectedSlotsByCourt,
    ]);

  const subtotal =
    selectedSlotDetails.reduce(
      (sum, item) =>
        sum + item.price,
      0
    );

  const total = subtotal;

  const selectedDateInfo =
    displayedDays[selectedDate] ??
    displayedDays[0];

  const selectedCourtNames =
    Array.from(
      new Set(
        selectedSlotDetails.map(
          (item) => item.courtName
        )
      )
    );

  /* -------------------------------------------------------------------------- */
  /* Mobile compact court                                                       */
  /* -------------------------------------------------------------------------- */

  const renderMobileCourt = (
    courtItem: CourtCard
  ) => {
    const slots =
      courtSlots[courtItem.id] ?? [];

    const selectedSlots =
      selectedSlotsByCourt[courtItem.id] ??
      [];

    const isActiveCourt =
      selectedSlots.length > 0;

    return (
      <div
        key={courtItem.id}
        className={`rounded-2xl border p-2.5 ${
          isActiveCourt
            ? "border-amber-400 bg-amber-50/40"
            : "border-gray-200 bg-white"
        } ${
          courtItem.status === 2
            ? "opacity-60 grayscale"
            : ""
        }`}
      >
        {/* Compact court header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-100 text-[#A65A2A]">
              <House size={20} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate text-sm font-black text-gray-900">
                  {courtItem.name}
                </h3>

                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    courtItem.status === 2
                      ? "bg-red-500"
                      : "bg-green-500"
                  }`}
                />
              </div>

              <p className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-gray-400">
                LKR{" "}
                {courtItem.price.toLocaleString()}{" "}
                / slot
              </p>
            </div>
          </div>

          {isActiveCourt && (
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-[#A65A2A] px-2 py-1 text-[9px] font-black text-white">
              <CheckCircle2 size={10} />
              {selectedSlots.length}
            </div>
          )}
        </div>

        {/* Mobile slot heading */}
        <div className="mt-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Clock3
              size={12}
              className="text-amber-600"
            />

            <span className="text-[10px] font-black text-gray-800">
              Time slots
            </span>
          </div>

          <span className="text-[8px] font-bold uppercase tracking-wide text-gray-400">
            Adjacent
          </span>
        </div>

        {/* Compact mobile slots */}
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {slots.length > 0 ? (
            slots.map((slot, index) => {
              const disabled =
                courtItem.status === 2 ||
                !slot.available ||
                isPastSlot(
                  slot.label,
                  selectedDate
                );

              const isSelected =
                selectedSlots.includes(index);

              return (
                <button
                  key={slot.id}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    toggleSlot(
                      courtItem.id,
                      index
                    )
                  }
                  className={`relative flex min-h-[42px] items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left transition-all ${
                    disabled
                      ? "cursor-not-allowed border-red-100 bg-red-50/70 opacity-50"
                      : isSelected
                        ? "border-[#A65A2A] bg-[#A65A2A] text-white shadow-sm"
                        : "border-gray-200 bg-gray-50/70 text-gray-800 active:scale-[0.98]"
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`truncate text-[9px] font-extrabold leading-3 ${
                        isSelected
                          ? "text-white"
                          : "text-gray-800"
                      }`}
                    >
                      {slot.label}
                    </p>

                    <p
                      className={`mt-0.5 text-[7px] font-semibold ${
                        disabled
                          ? "text-red-400"
                          : isSelected
                            ? "text-white/70"
                            : "text-gray-400"
                      }`}
                    >
                      {disabled
                        ? "Unavailable"
                        : "Available"}
                    </p>
                  </div>

                  {isSelected && (
                    <CheckCircle2
                      size={12}
                      className="shrink-0"
                    />
                  )}
                </button>
              );
            })
          ) : (
            <div className="col-span-full flex h-20 items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50">
              <div className="text-center">
                <Clock3
                  size={15}
                  className="mx-auto text-amber-600"
                />
                <p className="mt-1 text-[9px] font-bold text-gray-500">
                  Loading slots...
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Selected court total */}
        {isActiveCourt && (
          <div className="mt-2 flex items-center justify-between rounded-lg bg-amber-100/70 px-2.5 py-1.5">
            <span className="text-[9px] font-bold text-amber-900">
              {selectedSlots.length} slot
              {selectedSlots.length > 1
                ? "s"
                : ""}{" "}
              selected
            </span>

            <span className="text-[9px] font-black text-amber-700">
              LKR{" "}
              {selectedSlotDetails
                .filter(
                  (item) =>
                    item.courtId ===
                    courtItem.id
                )
                .reduce(
                  (sum, item) =>
                    sum + item.price,
                  0
                )
                .toLocaleString()}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#fafafa] via-white to-[#fafafa] py-10 sm:py-14 lg:py-20">
      {/* Ambient background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-32 top-0 h-80 w-80 rounded-full bg-amber-200/25 blur-3xl" />

        <div className="absolute -right-32 top-1/3 h-96 w-96 rounded-full bg-orange-200/25 blur-3xl" />

        <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-amber-100/30 blur-3xl" />
      </div>

      {/* Loading */}
      {loading &&
        createPortal(
          <div className="fixed inset-0 z-[9999999999] flex items-center justify-center bg-black/60 px-4 backdrop-blur-md">
            <div className="w-full max-w-xs rounded-3xl border border-white/20 bg-white/10 p-7 text-center shadow-2xl backdrop-blur-xl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/25 border-t-white" />
              </div>

              <p className="mt-4 text-base font-bold text-white">
                Processing your booking
              </p>

              <p className="mt-1 text-sm text-white/70">
                Please wait a moment...
              </p>
            </div>
          </div>,
          document.body
        )}

      {/* Alert */}
      {pageAlert.visible && (
        <div className="relative z-[100]">
          <Alert
            variant={pageAlert.variant as any}
            title={pageAlert.title}
            description={
              pageAlert.description
            }
            onClose={() =>
              setPageAlert((s) => ({
                ...s,
                visible: false,
              }))
            }
          />
        </div>
      )}

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Hero */}
        <div className="mx-auto mb-8 max-w-4xl text-center sm:mb-10 lg:mb-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-extrabold uppercase tracking-[0.14em] text-amber-700 shadow-sm sm:px-4 sm:text-sm">
            <Sparkles size={15} />
            Indoor badminton
          </div>

          <h1 className="mt-5 bg-gradient-to-r from-black via-[#A65A2A] to-[#D48A52] bg-clip-text text-4xl font-black leading-[1.05] tracking-tight text-transparent sm:text-5xl lg:text-6xl">
            Book Your Court
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-gray-600 sm:text-base sm:leading-7">
            Choose your date, pick an available
            court slot, and reserve your
            badminton session in just a few
            steps.
          </p>
          <Link to="/badminton/track" className="mt-4 inline-flex items-center gap-1 rounded-lg border border-amber-200 px-4 py-2 text-sm font-bold text-amber-900 hover:bg-amber-50">
            Track your bookings <ChevronRight size={16} aria-hidden="true" />
          </Link>

          <div className="mx-auto mt-7 grid max-w-3xl grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white/90 px-4 py-3 shadow-sm">
              <House
                size={17}
                className="shrink-0 text-amber-600"
              />
              <span className="text-sm font-bold text-gray-800">
                Indoor courts
              </span>
            </div>

            <div className="flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white/90 px-4 py-3 shadow-sm">
              <Star
                size={17}
                className="shrink-0 text-amber-600"
              />
              <span className="text-sm font-bold text-gray-800">
                4.9 player rating
              </span>
            </div>

            <div className="flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white/90 px-4 py-3 shadow-sm">
              <ShieldCheck
                size={17}
                className="shrink-0 text-amber-600"
              />
              <span className="text-sm font-bold text-gray-800">
                Secure booking
              </span>
            </div>
          </div>
        </div>

        <aside aria-labelledby="recurring-bookings-title" className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm sm:px-5">
          <Info size={19} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-700" />
          <div>
            <h2 id="recurring-bookings-title" className="font-bold text-amber-950">Recurring bookings</h2>
            <p className="mt-1 leading-6 text-amber-900">
              To book recurring court slots, such as every Monday for three months, call the KVK Arena administrator at{" "}
              <a href="tel:+94765605885" className="whitespace-nowrap font-bold underline underline-offset-2 hover:text-amber-700">
                +94 76 560 5885
              </a>.
            </p>
          </div>
        </aside>

        {/* Date selector */}
        <div className="mb-7 overflow-hidden rounded-[1.75rem] border border-gray-200 bg-white shadow-[0_12px_45px_rgba(0,0,0,0.06)] sm:mb-8">
          <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <CalendarDays size={19} />
              </div>

              <div>
                <h2 className="text-base font-black text-gray-900 sm:text-lg">
                  Choose your date
                </h2>

                <p className="text-xs text-gray-500 sm:text-sm">
                  Select a working day to see
                  live court availability.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
              <Clock3 size={14} />
              Live availability
            </div>
          </div>

          <div className="overflow-x-auto px-3 py-4 sm:px-5">
            <div className="flex min-w-max gap-2.5 sm:grid sm:min-w-0 sm:grid-cols-7 sm:gap-3">
              {displayedDays.map(
                (item, index) => (
                  <button
                    key={item.fullDate}
                    type="button"
                    onClick={() =>
                      setSelectedDate(index)
                    }
                    className={`group min-w-[76px] cursor-pointer rounded-2xl border p-3 text-center transition-all duration-300 sm:min-w-0 sm:p-4 ${
                      selectedDate === index
                        ? "scale-[1.02] border-amber-500 bg-[#A65A2A] text-white shadow-lg shadow-amber-900/15"
                        : "border-gray-200 bg-white text-gray-700 hover:-translate-y-0.5 hover:border-amber-300 hover:bg-amber-50/40 hover:shadow-md"
                    }`}
                  >
                    <p
                      className={`text-[10px] font-extrabold uppercase tracking-wider ${
                        selectedDate === index
                          ? "text-white/80"
                          : "text-gray-400"
                      }`}
                    >
                      {item.day}
                    </p>

                    <p className="mt-0.5 text-2xl font-black sm:text-3xl">
                      {item.date}
                    </p>

                    <p
                      className={`text-[10px] font-bold uppercase ${
                        selectedDate === index
                          ? "text-white/80"
                          : "text-gray-400"
                      }`}
                    >
                      {item.month}
                    </p>

                    {item.isToday && (
                      <span
                        className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                          selectedDate === index
                            ? "bg-white/15 text-white"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        TODAY
                      </span>
                    )}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* Selected date heading */}
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-amber-700">
              Court availability
            </p>

            <h2 className="mt-1 text-2xl font-black tracking-tight text-gray-900 sm:text-3xl">
              {selectedDateInfo?.date}{" "}
              {selectedDateInfo?.month}
            </h2>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Info
              size={14}
              className="text-amber-600"
            />
            Select adjacent slots for each
            court
          </div>
        </div>

        {/* ================================================================== */}
        {/* MOBILE COURT VIEW                                                  */}
        {/* ================================================================== */}

        <div className="mb-5 block overflow-hidden rounded-[1.5rem] border border-gray-200 bg-white shadow-[0_10px_35px_rgba(0,0,0,0.06)] lg:hidden">
          <div className="border-b border-gray-100 bg-gradient-to-r from-[#fffaf5] via-white to-[#fff7ef] px-3.5 py-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-amber-700">
                  KVK Arena
                </p>

                <h2 className="mt-0.5 text-sm font-black text-gray-900">
                  Choose your court & time
                </h2>
              </div>

              <div className="flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-[8px] font-extrabold text-green-700">
                <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                LIVE
              </div>
            </div>
          </div>

          <div className="space-y-2.5 p-2.5">
            {courts.length > 0 ? (
              courts.map((court) =>
                renderMobileCourt(court)
              )
            ) : (
              <div className="flex h-32 items-center justify-center rounded-2xl border border-dashed border-gray-200 bg-gray-50">
                <div className="text-center">
                  <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-white shadow-sm">
                    <Clock3
                      size={17}
                      className="text-amber-600"
                    />
                  </div>

                  <p className="mt-2 text-xs font-bold text-gray-600">
                    Loading courts...
                  </p>

                  <p className="mt-0.5 text-[9px] text-gray-400">
                    Checking live availability
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-gray-100 bg-gray-50/70 px-3 py-2">
            <div className="flex items-center gap-1.5 text-[8px] font-semibold text-gray-500">
              <Info
                size={11}
                className="shrink-0 text-amber-600"
              />

              <span>
                Select adjacent slots within the
                same court.
              </span>
            </div>
          </div>
        </div>

        {/* ================================================================== */}
        {/* DESKTOP COURT VIEW - ORIGINAL DESIGN                               */}
        {/* ================================================================== */}

        <div className="hidden grid-cols-1 gap-5 lg:grid lg:grid-cols-2">
          {courts.map((courtItem) => {
            const slots =
              courtSlots[courtItem.id] ??
              [];

            const selectedSlots =
              selectedSlotsByCourt[
                courtItem.id
              ] ?? [];

            const isActiveCourt =
              selectedSlots.length > 0;

            return (
              <article
                key={courtItem.id}
                className={`group relative overflow-hidden rounded-[1.75rem] border bg-white transition-all duration-300 ${
                  isActiveCourt
                    ? "border-amber-500 shadow-[0_18px_55px_rgba(166,90,42,0.14)] ring-2 ring-amber-100"
                    : "border-gray-200 shadow-[0_10px_35px_rgba(0,0,0,0.05)] hover:-translate-y-1 hover:border-amber-300 hover:shadow-[0_18px_50px_rgba(0,0,0,0.09)]"
                } ${
                  courtItem.status === 2
                    ? "opacity-60 grayscale"
                    : ""
                }`}
              >
                <div className="relative h-40 overflow-hidden bg-gradient-to-br from-[#402014] via-[#713819] to-[#A65A2A] sm:h-44">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-14 -top-16 h-56 w-80 -rotate-[24deg] border border-white/15 p-4 sm:right-3"
                  >
                    <div className="relative h-full w-full border border-white/15">
                      <div className="absolute inset-x-0 top-1/2 border-t border-white/15" />
                      <div className="absolute inset-y-0 left-1/2 border-l border-white/15" />
                      <div className="absolute inset-y-0 left-1/4 right-1/4 border-x border-white/15" />
                    </div>
                  </div>
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                  <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none text-6xl leading-none font-black tracking-[0.16em] text-[#F1B17B]/25 sm:text-7xl">
                    KVK
                  </span>

                  <div className="absolute left-4 top-4 flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm ${
                        courtItem.status === 2
                          ? "bg-red-500/90"
                          : "bg-green-500/90"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />

                      {courtItem.status === 2
                        ? "Temporarily Closed"
                        : "Available"}
                    </span>
                  </div>

                  <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4 text-white">
                    <div>
                      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/70">
                        KVK Arena
                      </p>

                      <h3 className="text-2xl font-black tracking-tight sm:text-3xl">
                        {courtItem.name}
                      </h3>
                    </div>

                    <div className="shrink-0 rounded-2xl bg-black/30 px-3 py-2 text-right backdrop-blur-md">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-white/70">
                        Per slot
                      </p>

                      <p className="text-sm font-black sm:text-base">
                        LKR{" "}
                        {courtItem.price.toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-4 sm:p-5">
                  {/* Features */}
                  <div className="mb-5 flex flex-wrap gap-2">
                    {courtItem.features.map(
                      (feature) => (
                        <span
                          key={feature}
                          className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-[10px] font-bold text-amber-700"
                        >
                          <CircleCheck size={12} />
                          {feature}
                        </span>
                      )
                    )}
                  </div>

                  {/* Slot heading */}
                  <div className="mb-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <Clock3
                        size={16}
                        className="text-amber-600"
                      />

                      <h4 className="text-sm font-black text-gray-900">
                        Available time slots
                      </h4>
                    </div>

                    <span className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                      Adjacent selection
                    </span>
                  </div>

                  {/* Slots */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                    {slots.length > 0 ? (
                      slots.map(
                        (slot, index) => {
                          const disabled =
                            courtItem.status ===
                              2 ||
                            !slot.available ||
                            isPastSlot(
                              slot.label,
                              selectedDate
                            );

                          const isSelected =
                            selectedSlots.includes(
                              index
                            );

                          return (
                            <button
                              key={slot.id}
                              type="button"
                              disabled={
                                disabled
                              }
                              onClick={() =>
                                toggleSlot(
                                  courtItem.id,
                                  index
                                )
                              }
                              className={`relative min-h-[58px] overflow-hidden rounded-xl border px-2.5 py-2.5 text-left transition-all duration-200 ${
                                disabled
                                  ? "cursor-not-allowed border-red-100 bg-red-50/80 opacity-55"
                                  : isSelected
                                    ? "cursor-pointer border-amber-500 bg-[#A65A2A] text-white shadow-md shadow-amber-900/15"
                                    : "cursor-pointer border-gray-200 bg-white hover:-translate-y-0.5 hover:border-amber-300 hover:bg-amber-50/40 hover:shadow-sm"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <Clock3
                                  size={13}
                                  className={
                                    isSelected
                                      ? "text-white/80"
                                      : "text-amber-600"
                                  }
                                />

                                {isSelected && (
                                  <CheckCircle2
                                    size={14}
                                  />
                                )}
                              </div>

                              <p
                                className={`mt-1.5 text-[10px] font-extrabold leading-4 sm:text-[10px] ${
                                  isSelected
                                    ? "text-white"
                                    : "text-gray-800"
                                }`}
                              >
                                {slot.label}
                              </p>

                              <p
                                className={`mt-0.5 text-[9px] font-semibold ${
                                  disabled
                                    ? "text-red-400"
                                    : isSelected
                                      ? "text-white/70"
                                      : "text-gray-400"
                                }`}
                              >
                                {disabled
                                  ? "Unavailable"
                                  : "Available"}
                              </p>
                            </button>
                          );
                        }
                      )
                    ) : (
                      <div className="col-span-full flex min-h-[130px] items-center justify-center rounded-2xl border border-dashed border-gray-200 bg-gray-50/80 p-5 text-center">
                        <div>
                          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white shadow-sm">
                            <Clock3
                              size={18}
                              className="text-amber-600"
                            />
                          </div>

                          <p className="mt-3 text-sm font-bold text-gray-700">
                            Loading slots...
                          </p>

                          <p className="mt-1 text-xs text-gray-400">
                            Checking live
                            availability
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {isActiveCourt && (
                    <div className="mt-4 flex items-center justify-between rounded-xl bg-amber-50/70 px-3.5 py-3">
                      <span className="text-xs font-bold text-amber-900">
                        {selectedSlots.length}{" "}
                        slot
                        {selectedSlots.length >
                        1
                          ? "s"
                          : ""}{" "}
                        selected
                      </span>

                      <span className="text-xs font-black text-amber-700">
                        LKR{" "}
                        {selectedSlotDetails
                          .filter(
                            (item) =>
                              item.courtId ===
                              courtItem.id
                          )
                          .reduce(
                            (sum, item) =>
                              sum +
                              item.price,
                            0
                          )
                          .toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Booking summary */}
        <div
          className="mt-6 rounded-[1.75rem] border border-gray-200 bg-white shadow-[0_12px_45px_rgba(0,0,0,0.06)]">
          <div className="flex flex-col gap-4 border-b border-gray-100 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-green-50 text-green-600">
                <CheckCircle2 size={21} />
              </div>

              <div>
                <h2 className="text-lg font-black text-gray-900 sm:text-xl">
                  Booking summary
                </h2>

                <p className="text-xs text-gray-500 sm:text-sm">
                  Review your selection before continuing.
                </p>
              </div>
            </div>

            <div className="rounded-full bg-gray-50 px-3.5 py-2 text-xs font-bold text-gray-600">
              {selectedSlotDetails.length}{" "}
              slot
              {selectedSlotDetails.length !==
              1
                ? "s"
                : ""}{" "}
              selected
            </div>
          </div>

          <div className="grid gap-0 lg:grid-cols-[1fr_360px]">
            <div className="p-4 sm:p-6">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                    Court
                  </p>

                  <p className="mt-1 text-sm font-black text-gray-900">
                    {selectedCourtNames.length >
                    0
                      ? selectedCourtNames.join(
                          ", "
                        )
                      : "Select slots"}
                  </p>
                </div>

                <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                    Date
                  </p>

                  <p className="mt-1 text-sm font-black text-gray-900">
                    {selectedDateInfo?.date}{" "}
                    {selectedDateInfo?.month}
                  </p>
                </div>

                <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                    Slots
                  </p>

                  <p className="mt-1 text-sm font-black text-gray-900">
                    {selectedSlotDetails.length}
                  </p>
                </div>
              </div>

              {selectedSlotDetails.length >
              0 ? (
                <div className="mt-4 max-h-64 space-y-2 overflow-auto rounded-2xl border border-gray-100 bg-[#fcfaf8] p-3">
                  {selectedSlotDetails.map(
                    (slot) => (
                      <div
                        key={`${slot.courtId}-${slot.slotId}`}
                        className="flex items-center justify-between gap-4 rounded-xl border border-gray-100 bg-white px-3.5 py-3 shadow-sm"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                            <Clock3 size={15} />
                          </div>

                          <div className="min-w-0">
                            <p className="truncate text-xs font-black text-gray-900 sm:text-sm">
                              {
                                slot.courtName
                              }
                            </p>

                            <p className="truncate text-[11px] text-gray-500 sm:text-xs">
                              {slot.label}
                            </p>
                          </div>
                        </div>

                        <p className="shrink-0 text-xs font-black text-amber-700 sm:text-sm">
                          LKR{" "}
                          {slot.price.toLocaleString()}
                        </p>
                      </div>
                    )
                  )}
                </div>
              ) : (
                <div className="mt-4 rounded-2xl border border-dashed border-gray-200 bg-gray-50/70 px-4 py-5 text-center">
                  <p className="text-sm font-bold text-gray-600">
                    No slots selected yet
                  </p>

                  <p className="mt-1 text-xs text-gray-400">
                    Choose one or more adjacent
                    slots above to continue.
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-gray-100 bg-gradient-to-b from-[#fffaf5] to-[#f8eee5] p-4 sm:p-6 lg:border-l lg:border-t-0">
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">
                  Subtotal
                </span>

                <span className="font-bold text-gray-900">
                  LKR{" "}
                  {subtotal.toLocaleString()}
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-4 border-t border-[#ead8c8] pt-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Total
                  </p>

                  <p className="mt-1 text-2xl font-black text-gray-900 sm:text-3xl">
                    LKR{" "}
                    {total.toLocaleString()}
                  </p>
                </div>

                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white shadow-sm">
                  <CreditCard
                    size={19}
                    className="text-amber-700"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={selectedSlotDetails.length === 0}
                onClick={
                  handleBookingMultipleSlots
                }
                className="group relative mt-5 flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-[#A65A2A] via-[#D4A76A] to-[#A65A2A] px-6 py-3.5 text-sm font-extrabold text-white shadow-[0_14px_30px_rgba(166,90,42,0.2)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_rgba(166,90,42,0.3)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
              >
                <CreditCard size={17} />

                <span className="relative z-10">
                  Proceed To Payment
                </span>

                <ChevronRight
                  size={17}
                  className="relative z-10 transition-transform group-hover:translate-x-0.5"
                />

                <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-1000 group-hover:translate-x-full" />
              </button>

              <div className="mt-3 flex items-start gap-2 text-[10px] leading-4 text-gray-500">
                <ShieldCheck
                  size={14}
                  className="mt-0.5 shrink-0 text-green-600"
                />

                <span>
                  Your selected slots will be
                  held while you complete the
                  booking.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Booking guidance */}
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-amber-100 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700 shadow-sm">
            <Info size={18} />
          </div>

          <div>
            <p className="text-sm font-black text-amber-950">
              Quick booking tip
            </p>

            <p className="mt-0.5 text-xs leading-5 text-amber-900/70 sm:text-sm">
              Pick slots on any court to build
              your booking. Within each court,
              selections need to stay adjacent.
            </p>
          </div>
        </div>
      </div>

      {/* ====================================================================== */}
      {/* CHECKOUT MODAL                                                         */}
      {/* ====================================================================== */}

      {isBookingModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9999999998] flex items-center justify-center bg-[#24170f]/70 px-3 py-4 backdrop-blur-md sm:px-5 sm:py-6">
            <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-[1.75rem] border border-white/70 bg-white shadow-[0_30px_90px_rgba(54,30,15,0.3)] sm:max-h-[90vh] sm:rounded-[2rem]">
              {/* Header */}
              <div className="shrink-0 border-b border-gray-100 bg-gradient-to-r from-[#fff8ef] via-white to-[#fff4e8] px-4 py-4 sm:px-7 sm:py-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#A65A2A]">
                      <CreditCard size={13} />
                      Booking checkout
                    </div>

                    <h3 className="mt-1.5 text-xl font-black tracking-tight text-gray-900 sm:text-3xl">
                      Review your booking
                    </h3>

                    <p className="mt-1 text-xs text-gray-500 sm:text-sm">
                      Add your contact details
                      and confirm the selected
                      slots.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={requestCloseBookingModal}
                    aria-label="Close booking review"
                    className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-sm transition hover:border-[#A65A2A] hover:bg-[#fff8ef] hover:text-[#A65A2A] disabled:opacity-50 disabled:cursor-not-allowed sm:h-10 sm:w-10"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Countdown */}
                <div
                  className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-bold ${
                    remainingSeconds <= 60
                      ? "border-red-200 bg-red-50 text-red-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  <Clock3 size={15} />
                  {remainingSeconds > 0 ? (
                    <span>
                      Slots held for{" "}
                      <span className="tabular-nums">
                        {formatCountdown(remainingSeconds)}
                      </span>{" "}
                      minutes
                    </span>
                  ) : (
                    <span>Your hold has expired. Please select the slots again.</span>
                  )}
                </div>

                <div className="mt-4 flex items-center gap-2 overflow-x-auto text-[10px] font-bold sm:text-xs">
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#A65A2A] px-3 py-1.5 text-white">
                    <CircleCheck size={13} />
                    Slots selected
                  </span>

                  <ChevronRight
                    size={13}
                    className="shrink-0 text-gray-300"
                  />

                  <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-gray-500">
                    <Users size={13} />
                    Your details
                  </span>

                  <ChevronRight
                    size={13}
                    className="shrink-0 text-gray-300"
                  />

                  <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-gray-500">
                    <CreditCard size={13} />
                    Confirm
                  </span>
                </div>
              </div>

              {/* Body */}
              <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-7 sm:py-6">
                <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
                  <div className="space-y-4">
                    {/* Date */}
                    <div className="flex items-center gap-3 rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-50 p-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700 shadow-sm">
                        <CalendarDays size={18} />
                      </div>

                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
                          Booking date
                        </p>

                        <p className="mt-0.5 text-base font-black text-gray-900 sm:text-lg">
                          {selectedDateInfo?.date}{" "}
                          {selectedDateInfo?.month}
                        </p>
                      </div>
                    </div>

                    {/* Customer details */}
                    <div className="rounded-2xl border border-gray-100 bg-white p-4 sm:p-5">
                      <div className="mb-4">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-[#A65A2A]">
                          Contact details
                        </p>

                        <h4 className="mt-1 text-lg font-black text-gray-900">
                          Who should receive the
                          booking SMS?
                        </h4>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-2 block text-xs font-bold text-gray-700">
                            Customer Name <span className="text-red-500">*</span>
                          </span>

                          <input
                            type="text"
                            required
                            aria-invalid={Boolean(customerNameError)}
                            value={customerName}
                            onChange={(event) => {
                              setCustomerName(event.target.value);
                              setCustomerNameError("");
                            }}
                            placeholder="Enter customer name"
                            className={`h-12 w-full rounded-xl border bg-white px-4 text-sm outline-none transition focus:ring-4 focus:ring-amber-100 ${
                              customerNameError
                                ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                                : "border-gray-200 focus:border-amber-500"
                            }`}
                          />

                          {customerNameError && (
                            <span
                              className="mt-1.5 block text-xs font-medium text-red-600"
                              role="alert"
                            >
                              {customerNameError}
                            </span>
                          )}
                        </label>

                        <label className="block">
                          <span className="mb-2 block text-xs font-bold text-gray-700">
                            Customer Mobile No <span className="text-red-500">*</span>
                          </span>

                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            pattern="07[0-9]{8}"
                            aria-invalid={Boolean(
                              customerPhoneError
                            )}
                            value={customerPhone}
                            onChange={(event) => {
                              setCustomerPhone(
                                event.target.value
                                  .replace(
                                    /\D/g,
                                    ""
                                  )
                                  .slice(
                                    0,
                                    10
                                  )
                              );

                              setCustomerPhoneError(
                                ""
                              );
                            }}
                            placeholder="07X XXX XXXX"
                            className={`h-12 w-full rounded-xl border bg-white px-4 text-sm outline-none transition focus:ring-4 focus:ring-amber-100 ${
                              customerPhoneError
                                ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                                : "border-gray-200 focus:border-amber-500"
                            }`}
                          />

                          <span className="mt-1.5 block text-xs text-gray-500">
                            Enter 10 digits
                            starting with
                            07.
                          </span>

                          {customerPhoneError && (
                            <span
                              className="mt-1.5 block text-xs font-medium text-red-600"
                              role="alert"
                            >
                              {
                                customerPhoneError
                              }
                            </span>
                          )}
                        </label>
                      </div>

                      <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50/80 p-3.5 text-xs leading-5 text-amber-900">
                        <Info
                          size={15}
                          className="mt-0.5 shrink-0 text-amber-700"
                        />

                        <span>
                          Please enter the
                          correct mobile
                          number because the
                          booking ID will be
                          sent by SMS.
                        </span>
                      </div>
                    </div>

                    {/* Selected slots */}
                    <div className="rounded-2xl border border-gray-100 bg-[#fcfaf8] p-4 sm:p-5">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                            Your selection
                          </p>

                          <h4 className="mt-1 text-base font-black text-gray-900">
                            Selected slots
                          </h4>
                        </div>

                        <span className="rounded-full bg-white px-3 py-1.5 text-[10px] font-bold text-gray-500 shadow-sm">
                          {
                            selectedSlotDetails.length
                          }{" "}
                          slot(s)
                        </span>
                      </div>

                      <div className="max-h-52 space-y-2 overflow-auto pr-1">
                        {selectedSlotDetails.map(
                          (slot) => (
                            <div
                              key={`${slot.courtId}-${slot.slotId}`}
                              className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-3 py-3 shadow-sm"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                                  <Clock3 size={14} />
                                </div>

                                <div className="min-w-0">
                                  <p className="truncate text-xs font-black text-gray-900">
                                    {
                                      slot.courtName
                                    }
                                  </p>

                                  <p className="truncate text-[11px] text-gray-500">
                                    {slot.label}
                                  </p>
                                </div>
                              </div>

                              <p className="shrink-0 text-xs font-black text-amber-700">
                                LKR{" "}
                                {slot.price.toLocaleString()}
                              </p>
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Checkout total */}
                  <div className="h-fit rounded-2xl border border-[#ead8c8] bg-gradient-to-b from-[#fffaf5] to-[#f8eee5] p-4 sm:p-5 lg:sticky lg:top-0">
                    <div className="mb-5">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#A65A2A]">
                        Order total
                      </p>

                      <h4 className="mt-1 text-xl font-black text-gray-900">
                        Booking payment
                      </h4>
                    </div>

                    <div className="space-y-3">
                      <div className="flex justify-between gap-4 text-sm">
                        <span className="text-gray-500">
                          Court(s)
                        </span>

                        <span className="max-w-[60%] text-right font-bold text-gray-900">
                          {selectedCourtNames.length >
                          0
                            ? selectedCourtNames.join(
                                ", "
                              )
                            : "Select slots"}
                        </span>
                      </div>

                      <div className="flex justify-between gap-4 text-sm">
                        <span className="text-gray-500">
                          Date
                        </span>

                        <span className="font-bold text-gray-900">
                          {selectedDateInfo?.date}{" "}
                          {
                            selectedDateInfo?.month
                          }
                        </span>
                      </div>

                      <div className="flex justify-between gap-4 text-sm">
                        <span className="text-gray-500">
                          Slots
                        </span>

                        <span className="font-bold text-gray-900">
                          {
                            selectedSlotDetails.length
                          }
                        </span>
                      </div>

                      <div className="border-t border-[#ead8c8] pt-4">
                        <div className="flex justify-between gap-4 text-sm">
                          <span className="text-gray-500">
                            Subtotal
                          </span>

                          <span className="font-bold text-gray-900">
                            LKR{" "}
                            {subtotal.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-end justify-between gap-4">
                        <span className="text-sm font-black text-gray-900">
                          Total
                        </span>

                        <span className="text-2xl font-black text-amber-700">
                          LKR{" "}
                          {total.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="mt-5">
                      <p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#A65A2A]">
                        Payment method
                      </p>
                      <div className="space-y-2" role="radiogroup" aria-label="Payment method">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={paymentMethod === "bank"}
                          onClick={() => setPaymentMethod("bank")}
                          className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition ${paymentMethod === "bank" ? "border-[#A65A2A] bg-white shadow-sm ring-2 ring-amber-100" : "border-[#ead8c8] bg-white/60 hover:bg-white"}`}
                        >
                          <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${paymentMethod === "bank" ? "border-[#A65A2A]" : "border-gray-300"}`}>
                            {paymentMethod === "bank" && <span className="h-2 w-2 rounded-full bg-[#A65A2A]" />}
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 text-sm font-black text-gray-900"><Landmark size={14} /> Bank transfer</span>
                            <span className="mt-0.5 block text-[11px] leading-4 text-gray-500">Pay by bank transfer and upload your payment slip within 1 hour.</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          aria-checked={paymentMethod === "gateway"}
                          aria-disabled={!gatewayEnabled}
                          disabled={!gatewayEnabled}
                          onClick={() => setPaymentMethod("gateway")}
                          className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${!gatewayEnabled ? "cursor-not-allowed border-gray-200 bg-gray-50 opacity-60" : paymentMethod === "gateway" ? "cursor-pointer border-[#A65A2A] bg-white shadow-sm ring-2 ring-amber-100" : "cursor-pointer border-[#ead8c8] bg-white/60 hover:bg-white"}`}
                        >
                          <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${paymentMethod === "gateway" ? "border-[#A65A2A]" : "border-gray-300"}`}>
                            {paymentMethod === "gateway" && <span className="h-2 w-2 rounded-full bg-[#A65A2A]" />}
                          </span>
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-1.5 text-sm font-black text-gray-900">
                              <CreditCard size={14} /> Payment gateway
                              {!gatewayEnabled && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-gray-600">Unavailable</span>}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-4 text-gray-500">Pay online by card and get an instant confirmation.</span>
                          </span>
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={loading || remainingSeconds <= 0 || (paymentMethod === "gateway" && !gatewayEnabled)}
                      onClick={
                        handleConfirmBooking
                      }
                      className="mt-5 flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#A65A2A] via-[#D4A76A] to-[#A65A2A] px-6 py-3.5 text-sm font-extrabold text-white shadow-[0_14px_30px_rgba(166,90,42,0.22)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_36px_rgba(166,90,42,0.3)] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <CreditCard size={17} />

                      {loading
                        ? "Processing..."
                        : paymentMethod === "bank"
                          ? "Book with bank transfer"
                          : "Pay with card"}
                    </button>

                    <div className="mt-4 flex items-start gap-2 text-[10px] leading-4 text-gray-500">
                      <ShieldCheck
                        size={14}
                        className="mt-0.5 shrink-0 text-green-600"
                      />

                      <span>
                        Your selected booking
                        is being held while
                        the confirmation is
                        processed. Bank transfer bookings are held
                        for 1 hour while you upload your slip.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ====================================================================== */}
      {/* BANK TRANSFER SUCCESS                                                  */}
      {/* ====================================================================== */}

      {bookingResult &&
        createPortal(
          <div className="fixed inset-0 z-[9999999998] flex items-center justify-center bg-[#24170f]/70 px-3 py-4 backdrop-blur-md">
            <div className="flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-[1.75rem] border border-white/70 bg-white shadow-[0_30px_90px_rgba(54,30,15,0.3)]">
              <div className="shrink-0 bg-gradient-to-r from-[#fff8ef] via-white to-[#fff4e8] px-5 py-5 text-center sm:px-7">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle2 size={26} />
                </div>
                <h3 className="mt-3 text-xl font-black text-gray-900">Booking received</h3>
                <p className="mt-1 text-xs text-gray-500 sm:text-sm">
                  Your slots are held until{" "}
                  <span className="font-bold text-gray-800">
                    {new Date(bookingResult.paymentDueUtc).toLocaleTimeString("en-LK", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Colombo" })}
                  </span>
                  . Upload your payment slip before then or the slots will be released.
                </p>
              </div>

              <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-5 sm:px-7">
                <div className="flex items-center justify-between rounded-xl border border-[#ead8c8] bg-[#fffaf5] px-4 py-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#A65A2A]">Reference</p>
                    <p className="font-mono text-sm font-black text-gray-900">{bookingResult.reference.replace(/-/g, "").slice(0, 8).toUpperCase()}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#A65A2A]">Amount to pay</p>
                    <p className="text-lg font-black text-amber-700">LKR {bookingResult.finalAmount.toLocaleString()}</p>
                  </div>
                </div>

                {(() => {
                  const env = getEnv();
                  const bank = bookingResult.bankTransfer ?? {
                    bankName: String(env.BADMINTON_BANK_NAME ?? "").trim(),
                    accountOwnerName: String(env.BADMINTON_ACCOUNT_OWNER_NAME ?? "").trim(),
                    accountNumber: String(env.BADMINTON_ACCOUNT_NUMBER ?? "").trim(),
                    branchName: String(env.BADMINTON_BRANCH_NAME ?? "").trim(),
                  };
                  return (
                    <div className="rounded-xl border border-gray-100 bg-white p-4">
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-gray-500"><Landmark size={14} /> Bank transfer details</p>
                      <dl className="space-y-1.5 text-sm">
                        {[
                          ["Bank", bank.bankName],
                          ["Account name", bank.accountOwnerName],
                          ["Account number", bank.accountNumber],
                          ["Branch", bank.branchName],
                        ].map(([label, value]) => (
                          <div key={label} className="flex justify-between gap-4">
                            <dt className="text-gray-500">{label}</dt>
                            <dd className="text-right font-bold text-gray-900">{value || "-"}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })()}

                <div className="flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50/80 p-3.5 text-xs leading-5 text-amber-900">
                  <Info size={15} className="mt-0.5 shrink-0 text-amber-700" />
                  <span>
                    {bookingResult.smsSent
                      ? "We sent you an SMS with a link to track your booking."
                      : "We could not send the SMS, so please note the tracking link below."}{" "}
                    Open the tracking page, search your booking with your mobile number and upload your payment slip (PDF, PNG or JPEG) within 1 hour. Your booking is confirmed once we approve the slip.
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col gap-2 border-t border-gray-100 px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
                <button
                  type="button"
                  onClick={() => setBookingResult(null)}
                  className="min-h-11 cursor-pointer rounded-xl border border-gray-200 px-5 text-sm font-bold text-gray-700 transition hover:bg-gray-50"
                >
                  Close
                </button>
                <Link
                  to="/badminton/track"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#A65A2A] via-[#D4A76A] to-[#A65A2A] px-5 text-sm font-extrabold text-white shadow-[0_10px_24px_rgba(166,90,42,0.25)]"
                >
                  Track &amp; upload slip <ChevronRight size={16} />
                </Link>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ====================================================================== */}
      {/* CLOSE CONFIRMATION DIALOG                                              */}
      {/* ====================================================================== */}

      {isCloseConfirmOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9999999999] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-amber-200 bg-white p-6 shadow-2xl">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                  <AlertTriangle size={20} />
                </div>

                <div>
                  <h3 className="text-base font-bold text-gray-900">Close this booking?</h3>

                  <p className="mt-1.5 text-sm text-gray-600">
                    Your selected slots will stay reserved for{" "}
                    <span className="font-bold text-amber-700">
                      {formatCountdown(remainingSeconds)}
                    </span>{" "}
                    minutes, then they'll automatically become available to other customers
                    again.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={cancelCloseBookingModal}
                  className="h-11 flex-1 cursor-pointer rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
                >
                  Keep Booking
                </button>

                <button
                  type="button"
                  onClick={confirmCloseBookingModal}
                  className="h-11 flex-1 cursor-pointer rounded-xl bg-amber-500 text-sm font-semibold text-white transition hover:bg-amber-600"
                >
                  Close Anyway
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}

