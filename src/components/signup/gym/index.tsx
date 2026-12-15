import GymPlanPrice, { OpeningPromotionNotice } from "@/components/gym-plan-price";
import GymDataState from "@/components/gym-data-state";
import { useState, useEffect } from "react";
import gymImage from "@/assets/gym-signup.jpg";
import { getMembershipFeatures, getMembershipPlans } from "@/services/memberships-api";
import { loginMember, registerMember } from "@/services/auth-api";
import Alert from "@/components/alert";
import { hasPendingGymPayment, resumeGymPayment, startGymPayment } from "@/services/gym-checkout";
import { X } from "lucide-react";
import GymPaymentNotice from "@/components/gym-payment-notice";

interface SignupModalProps {
  open: boolean;
  onClose: () => void;
  onlineSignupEnabled?: boolean;
}

export default function SignupModal({ open, onClose, onlineSignupEnabled = true }: SignupModalProps) {
  const [step, setStep] = useState(1);
  const [gender, setGender] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [dataError, setDataError] = useState(false);
  const [plans, setPlans] = useState<any[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const selectedPlanDetails = plans.find((plan) => plan.id === selectedPlan);
  const [registeredMemberId, setRegisteredMemberId] = useState<string | null>(null);
  const [pageAlert, setPageAlert] = useState<{
    visible: boolean;
    variant?: "success" | "error" | "warning" | "info";
    title?: string;
    description?: string;
  }>({ visible: false });
  const [loading, setLoading] = useState(false);
  const [paymentInProgress, setPaymentInProgress] = useState(false);
  const [loadingLogin, setLoadingLogin] = useState(false);


  const fetchMembershipPlans = async () => {
    setIsDataLoading(true);
    setDataError(false);
    try {
      const res = await getMembershipPlans();
      setPlans(res.additionalData.response.filter((plan: any) => Number(plan.isActive) === 1));
    } catch (error) {
      console.error("Error fetching membership plans:", error);
      setDataError(true);
    } finally {
      setIsDataLoading(false);
    }
  };

  useEffect(() => {
    if (onlineSignupEnabled) fetchMembershipPlans();
  }, [onlineSignupEnabled]);

  useEffect(() => {
    if (plans.length > 0 && !selectedPlan) {
      const first = plans.find((p) => p.isActive === 1);
      if (first) setSelectedPlan(first.id);
    }
  }, [plans]);

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    dob: "",
    password: "",
  });
  const [serverError, setServerError] = useState<string | null>(null);
  const [errors, setErrors] = useState<any>({});
  const [authMode, setAuthMode] = useState<"signup" | "signin">("signup");

  const [loginForm, setLoginForm] = useState({
    email: "",
    password: "",
  });

  const resetSignupState = () => {
    setStep(1);
    setGender(null);
    setConfirm(false);
    setSelectedPlan(null);
    setRegisteredMemberId(null);
    setPageAlert({ visible: false });
    setLoading(false);
    setPaymentInProgress(false);
    setServerError(null);
    setErrors({});
    setAuthMode("signup");
    setForm({
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      dob: "",
      password: "",
    });
    setLoginForm({ email: "", password: "" });
    localStorage.removeItem("newMemberId");
  };

  const handleClose = async () => {
    resetSignupState();
    onClose();
  };

  const handleChange = (e: any) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleLogin = async () => {
    setLoadingLogin(true);

    const body = {
      username: loginForm.email,
      password: loginForm.password,
    };

    try {
      const response = await loginMember(body);

      localStorage.setItem("gymSessionExpiresAt", String(response.sessionExpiresAt));
      localStorage.setItem(
        "memberName",
        response.firstName + " " + response.lastName,
      );
      localStorage.setItem("memberEmail", response.email);
      localStorage.setItem("memberId", response.memberId);
      localStorage.setItem("memberType", response.memberType);

      if (response.email === loginForm.email) {
        setPageAlert({
          visible: true,
          variant: "success",
          title: "Login Successful",
          description: "You have been logged in successfully.",
        });
      }

      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } catch (error: any) {
      setPageAlert({
        visible: true,
        variant: "error",
        title: "Login Failed",
        description: "Invalid credentials. Please try again.",
      });

    } finally {
      setLoadingLogin(false);
    }
  };

  const validate = () => {
    const newErrors: any = {};

    if (!form.firstName.trim()) newErrors.firstName = "First name is required";

    if (!form.lastName.trim()) newErrors.lastName = "Last name is required";

    if (!form.email.trim()) {
      newErrors.email = "Email is required";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      newErrors.email = "Invalid email format";
    }

    if (!form.password.trim()) {
      newErrors.password = "Password is required";
    } else if (form.password.length < 6) {
      newErrors.password = "Password must be at least 6 characters";
    }

    if (!form.phone.trim()) {
      newErrors.phone = "Phone is required";
    } else if (
      form.phone.length !== 9 ||
      !/^7\d{8}$/.test(form.phone)
    ) {
      newErrors.phone = "Phone number must be 9 digits and start with 7";
    }

    if (!form.dob) {
      newErrors.dob = "Date of birth is required";
    } else {
      const [year, month, day] = form.dob.split("-").map(Number);
      const date = new Date(year, month - 1, day);
      const today = new Date();
      const isValidDate =
        /^\d{4}-\d{2}-\d{2}$/.test(form.dob) &&
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day;
      const isReasonableDate = date >= new Date(1900, 0, 1) && date <= today;

      if (!isValidDate || !isReasonableDate) {
        newErrors.dob = "Please enter a valid date of birth";
      }
    }

    if (!gender) newErrors.gender = "Please select gender";

    if (!confirm) newErrors.confirm = "You must confirm before continuing";

    setErrors(newErrors);

    return Object.keys(newErrors).length === 0;
  };

  const isValid =
    form.firstName &&
    form.lastName &&
    form.email &&
    form.phone &&
    form.dob &&
    form.password &&
    gender &&
    confirm;

  const paymentCallbacks = {
    onPaid: () => { setPaymentInProgress(false); window.location.reload(); },
    onPending: () => {
      setPaymentInProgress(false);
      setPageAlert({ visible: true, variant: "info", title: "Payment awaiting confirmation",
        description: "We are waiting for payment confirmation. Please refresh to check again before making another payment." });
    },
    onCancelled: () => {
      setPaymentInProgress(false);
      setPageAlert({ visible: true, variant: "warning", title: "Payment not completed",
        description: "The payment was cancelled or failed. Your membership has not been changed." });
    },
    onError: (error: any) => {
      setPaymentInProgress(false);
      setPageAlert({ visible: true, variant: "error", title: "Payment status",
        description: error?.response?.data?.message || error?.message || String(error || "Unable to confirm payment. Please refresh to check again.") });
    },
  };

  useEffect(() => {
    if (!open || !onlineSignupEnabled || !hasPendingGymPayment()) return;
    setPaymentInProgress(true);
    void resumeGymPayment(paymentCallbacks);
  }, [open, onlineSignupEnabled]);

  const handleRegister = async () => {
    if (!validate() || !selectedPlan) return null;
    setServerError(null);
    setLoading(true);
    try {
      const body = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        dateOfBirth: new Date(form.dob).toISOString(),
        password: form.password.trim(),
        memberType: 1,
        gender: gender,
        membershipPlanId: selectedPlan,
        deviceFingerprintId1: null,
        deviceFingerprintId2: null,
      };

      const res = await registerMember(body);
      const created =
        res?.additionalData?.response ?? res?.response ?? res ?? null;
      const newMemberId = created?.id ?? created?.memberId ?? null;

      if (!newMemberId) throw new Error("Registration did not return a member ID. Please contact the gym before retrying.");

      localStorage.setItem("newMemberId", newMemberId);
      setRegisteredMemberId(newMemberId);
      return newMemberId as string;
    } catch (error: any) {
      const message =
        error?.response?.data?.message ||
        error?.message ||
        "An error occurred while registering";

      setServerError(message);

      setPageAlert({
        visible: true,
        variant: "error",
        title: "Registration Failed",
        description: message,
      });
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleInitPayment = async () => {
    if (paymentInProgress || !selectedPlan) return;
    setPaymentInProgress(true);
    try {
      const memberId = registeredMemberId ?? await handleRegister();
      if (!memberId) {
        setPaymentInProgress(false);
        return;
      }
      const account = await loginMember({ username: form.email.trim(), password: form.password.trim() }, true);
      if (account?.memberId !== memberId)
        throw new Error("Unable to verify the new Gym account. Sign in to continue.");
      await startGymPayment({
        amount: Number(plans.find((p) => p.id === selectedPlan)?.price ?? 0),
        memberId,
        membershipPlanId: selectedPlan,
      }, { firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone }, paymentCallbacks);
      
    } catch (error) { paymentCallbacks.onError(error); }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-5000 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md overflow-y-auto">
      {pageAlert.visible && (
        <div>
          <Alert
            variant={pageAlert.variant as any}
            title={pageAlert.title}
            description={pageAlert.description}
            onClose={() => setPageAlert((s) => ({ ...s, visible: false }))}
          />
        </div>
      )}

      {loading && (
        <div className="fixed inset-0 z-[9999999999] flex items-center justify-center bg-black/60 backdrop-blur-md">
          <div className="flex flex-col items-center gap-3">
            <div className="h-14 w-14 animate-spin rounded-full border-4 border-white/30 border-t-white"></div>
            <p className="text-sm text-white font-medium">Registering...</p>
          </div>
        </div>
      )}

      {loadingLogin && (
        <div className="fixed inset-0 z-[9999999999] flex items-center justify-center bg-black/60 backdrop-blur-md">
          <div className="flex flex-col items-center gap-3">
            <div className="h-14 w-14 animate-spin rounded-full border-4 border-white/30 border-t-white"></div>
            <p className="text-sm text-white font-medium">Logging in...</p>
          </div>
        </div>
      )}

      <div className="relative w-full max-w-6xl min-h-[90vh] overflow-y-auto max-h-[95vh] md:overflow-hidden rounded-[32px] bg-white shadow-[0_40px_100px_rgba(0,0,0,0.25)]">
        {/* CLOSE */}
        <button
          onClick={handleClose}
          className="absolute right-5 top-5 z-50 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/10 hover:bg-black/20"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="grid min-h-[90vh] md:grid-cols-[42%_58%]">
          {/* LEFT PANEL */}
          <div className="relative hidden md:block h-full">
            <img
              src={gymImage}
              alt="Gym"
              className="absolute inset-0 h-full w-full object-cover"
            />

            <div className="absolute inset-0 bg-gradient-to-br from-black/85 via-black/60 to-[#296BE1]/70" />

            <div className="relative flex h-full flex-col justify-end p-10 text-white">
              <div className="mb-5 inline-flex w-fit rounded-full bg-white/10 px-4 py-1 text-xs font-semibold backdrop-blur">
                PREMIUM FITNESS CLUB
              </div>

              <h2 className="text-5xl font-black leading-tight">
                Build Your <br /> Best Body
              </h2>

              <p className="mt-4 max-w-sm text-sm text-gray-200">
                Join expert trainers, modern equipment, and premium fitness
                programs.
              </p>
            </div>
          </div>

          {/* RIGHT PANEL */}
          <div className="bg-gradient-to-br from-white via-slate-50 to-slate-100 p-6 md:p-10 max-h-[95vh] overflow-y-auto">
            {/* AUTH TABS */}
            <div className="mb-6 rounded-xl bg-slate-200 p-1 flex">
              <button
                onClick={() => setAuthMode("signup")}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition cursor-pointer ${
                  authMode === "signup"
                    ? "bg-white text-[#296BE1] shadow"
                    : "text-slate-600"
                }`}
              >
                Sign Up
              </button>

              <button
                onClick={() => setAuthMode("signin")}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition cursor-pointer ${
                  authMode === "signin"
                    ? "bg-white text-[#296BE1] shadow"
                    : "text-slate-600"
                }`}
              >
                Sign In
              </button>
            </div>
            {authMode === "signup" && !onlineSignupEnabled && <GymPaymentNotice
              title="Online gym registration is temporarily unavailable"
              description="To register for a gym membership, please call our administrator."
            />}
            {/* HEADER */}
            {(authMode === "signin" || onlineSignupEnabled) && <div className="mb-6">
              <span className="inline-flex rounded-full bg-[#296BE1]/10 px-3 py-1 text-xs font-semibold text-[#296BE1]">
                JOIN NOW
              </span>

              <h3 className="mt-3 text-3xl font-black text-slate-900">
                {authMode === "signup"
                  ? "Start Your Fitness Journey"
                  : "Welcome Back"}
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                {authMode === "signup"
                  ? "Register in minutes and choose your plan."
                  : "Sign in to access your membership account."}
              </p>
            </div>}

            {/* STEP */}
            {onlineSignupEnabled && authMode === "signup" && (
              <div className="mb-8 flex items-center">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#296BE1] text-xs font-bold text-white">
                    1
                  </div>
                  <span className="text-sm font-semibold">Registration</span>
                </div>

                <div className="mx-4 h-[2px] flex-1 bg-slate-200" />

                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                      step === 2
                        ? "bg-[#296BE1] text-white"
                        : "border border-slate-300 text-slate-400"
                    }`}
                  >
                    2
                  </div>

                  <span
                    className={
                      step === 2
                        ? "text-sm font-semibold"
                        : "text-sm text-slate-400"
                    }
                  >
                    Membership
                  </span>
                </div>
              </div>
            )}

            {authMode === "signin" && (
              <>
                <div className="space-y-4">
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      Email
                    </label>

                    <input
                      type="email"
                      placeholder="Enter your email"
                      value={loginForm.email}
                      onChange={(e) =>
                        setLoginForm({
                          ...loginForm,
                          email: e.target.value,
                        })
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#296BE1] focus:ring-4 focus:ring-[#296BE1]/10"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      Password
                    </label>

                    <input
                      type="password"
                      placeholder="Enter your password"
                      value={loginForm.password}
                      onChange={(e) =>
                        setLoginForm({
                          ...loginForm,
                          password: e.target.value,
                        })
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#296BE1] focus:ring-4 focus:ring-[#296BE1]/10"
                    />
                  </div>

                  <button
                    disabled={!loginForm.email || !loginForm.password}
                    onClick={() => {
                      handleLogin();
                    }}
                    // disabled styles
                    className="mt-4 h-11 w-full rounded-xl bg-[#296BE1] text-white text-sm font-semibold hover:bg-[#2158bc] transition cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                  >
                    Sign In
                  </button>
                </div>
              </>
            )}

            {serverError && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                {serverError}
              </div>
            )}

            {/* STEP 1 */}
            {onlineSignupEnabled && authMode === "signup" && step === 1 && (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  {/* FIRST NAME */}
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      First Name
                    </label>

                    <input
                      name="firstName"
                      placeholder="Enter first name"
                      value={form.firstName}
                      onChange={handleChange}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#296BE1] focus:ring-4 focus:ring-[#296BE1]/10"
                    />

                    {errors.firstName && (
                      <p className="mt-1 text-xs text-red-500">
                        {errors.firstName}
                      </p>
                    )}
                  </div>

                  {/* LAST NAME */}
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      Last Name
                    </label>

                    <input
                      name="lastName"
                      placeholder="Enter last name"
                      value={form.lastName}
                      onChange={handleChange}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#296BE1] focus:ring-4 focus:ring-[#296BE1]/10"
                    />

                    {errors.lastName && (
                      <p className="mt-1 text-xs text-red-500">
                        {errors.lastName}
                      </p>
                    )}
                  </div>

                  {/* EMAIL */}
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      Email
                    </label>

                    <input
                      name="email"
                      placeholder="Enter email"
                      value={form.email}
                      onChange={handleChange}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#296BE1] focus:ring-4 focus:ring-[#296BE1]/10"
                    />

                    {errors.email && (
                      <p className="mt-1 text-xs text-red-500">
                        {errors.email}
                      </p>
                    )}
                  </div>

                  {/* PASSWORD */}
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      Password
                    </label>

                    <input
                      type="password"
                      name="password"
                      placeholder="Enter password"
                      value={form.password}
                      onChange={handleChange}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#296BE1] focus:ring-4 focus:ring-[#296BE1]/10"
                    />

                    {errors.password && (
                      <p className="mt-1 text-xs text-red-500">
                        {errors.password}
                      </p>
                    )}
                  </div>

                  {/* PHONE */}
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      Phone
                    </label>

                    <div className="flex h-10 overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <div className="flex items-center border-r border-slate-200 px-3 text-sm font-semibold">
                        +94
                      </div>

                      <input
                        name="phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={9}
                        placeholder="XX XXX XXXX"
                        value={form.phone}
                        onChange={handleChange}
                        className="w-full px-3 text-sm outline-none"
                      />
                    </div>

                    {errors.phone && (
                      <p className="mt-1 text-xs text-red-500">
                        {errors.phone}
                      </p>
                    )}
                  </div>

                  {/* DOB */}
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      DOB
                    </label>

                    <input
                      type="date"
                      name="dob"
                      value={form.dob}
                      onChange={handleChange}
                      min="1900-01-01"
                      max={new Date().toLocaleDateString("en-CA")}
                      className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-[#296BE1] focus:ring-4 focus:ring-[#296BE1]/10"
                    />

                    {errors.dob && (
                      <p className="mt-1 text-xs text-red-500">{errors.dob}</p>
                    )}
                  </div>

                  {/* GENDER */}
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                      Gender
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setGender(1)}
                        className={`h-10 rounded-xl border cursor-pointer text-sm ${
                          gender === 1
                            ? "bg-[#296BE1] text-white border-[#296BE1]"
                            : "bg-white"
                        }`}
                      >
                        Male
                      </button>

                      <button
                        type="button"
                        onClick={() => setGender(2)}
                        className={`h-10 rounded-xl border cursor-pointer text-sm ${
                          gender === 2
                            ? "bg-[#296BE1] text-white border-[#296BE1]"
                            : "bg-white"
                        }`}
                      >
                        Female
                      </button>
                    </div>

                    {errors.gender && (
                      <p className="mt-1 text-xs text-red-500">
                        {errors.gender}
                      </p>
                    )}
                  </div>
                </div>

                {/* CONFIRM CHECKBOX */}
                <div className="mt-6 flex items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
                  <input
                    type="checkbox"
                    checked={confirm}
                    onChange={() => setConfirm(!confirm)}
                    className=" cursor-pointer"
                  />

                  <p className="text-xs text-slate-600">
                    I confirm that all information is correct and understand
                    this action cannot be undone.
                  </p>
                </div>

                {/* BUTTON */}
                <button
                  onClick={() => {
                    const ok = validate();
                    if (!ok) return;

                    setServerError(null);
                    setStep(2);
                  }}
                  disabled={!isValid || loading}
                  className={`mt-6 h-11 w-full rounded-xl text-sm font-semibold transition ${
                    isValid && !loading
                      ? "bg-[#296BE1] text-white shadow-lg shadow-[#296BE1]/20 hover:bg-[#2158bc] cursor-pointer"
                      : "cursor-not-allowed bg-slate-200 text-slate-400"
                  }`}
                >
                  Continue to Membership
                </button>
              </>
            )}

            {/* STEP 2 */}
            {onlineSignupEnabled && authMode === "signup" && step === 2 && (
              <>
                {/* HEADER */}
                <div className="mb-4">
                  <h3 className="text-xl font-bold text-slate-900">
                    Choose Your Membership
                  </h3>
                  <p className="text-sm text-slate-500">
                    Select a plan to continue payment
                  </p>
                </div>

                {(isDataLoading || dataError || plans.length === 0) && (
                  <GymDataState loading={isDataLoading} error={dataError} label="membership plans" onRetry={() => void fetchMembershipPlans()} />
                )}
                {/* PLAN CARDS */}
                <div className="grid gap-3 md:grid-cols-2">
                  {plans
                    .filter((p) => p.isActive === 1)
                    .map((plan) => {
                      const isSelected = selectedPlan === plan.id;

                      return (
                        <button
                          key={plan.id}
                          onClick={() => setSelectedPlan(plan.id)}
                          className={`text-left rounded-2xl border p-4 cursor-pointer transition-all duration-200 hover:shadow-md ${
                            isSelected
                              ? "border-[#296BE1] bg-[#296BE1]/5 shadow-lg"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          {/* TITLE */}
                          <div className="flex items-start justify-between">
                            <div>
                              <h4 className="font-bold text-slate-900">
                                {plan.title}
                              </h4>

                              <p className="text-xs text-slate-500 mt-1">
                                {plan.durationInDays === 1
                                  ? "1 Day"
                                  : plan.durationInDays === 30
                                    ? "1 Month"
                                    : plan.durationInDays === 90
                                      ? "3 Months"
                                      : plan.durationInDays === 365
                                        ? "1 Year"
                                        : `${plan.durationInDays} Days`}
                              </p>
                            </div>

                            <div className="text-[#296BE1] font-black text-lg">
                              <GymPlanPrice price={plan.price} discountedPrice={plan.discountedPrice} />
                            </div>
                          </div>

                          {/* DESCRIPTION */}
                          <p className="mt-3 text-xs text-slate-500 line-clamp-2">
                            {plan.description}
                          </p>

                          {/* FEATURES PREVIEW */}
                          {plan.discountedPrice != null && <OpeningPromotionNotice />}
                          <div className="mt-3 flex flex-wrap gap-1">
                            {getMembershipFeatures(plan.features)
                              .slice(0, 3)
                              .map((f: string) => (
                                <span
                                  key={f}
                                  className="text-[10px] px-2 py-1 rounded-full bg-slate-100 text-slate-600"
                                >
                                  {f.trim()}
                                </span>
                              ))}
                          </div>
                        </button>
                      );
                    })}
                </div>

                {selectedPlanDetails?.discountedPrice != null && (
                  <p className="mt-4 text-sm text-slate-600">
                    Online checkout total: LKR {Number(selectedPlanDetails.price).toLocaleString("en-LK")}
                  </p>
                )}
                {/* ACTIONS */}
                <div className="mt-6 flex gap-3">
                  {!registeredMemberId && <button
                    type="button"
                    disabled={loading || paymentInProgress}
                    onClick={() => setStep(1)}
                    className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 disabled:opacity-50"
                  >Back</button>}
                  <button
                    disabled={!selectedPlan || loading || paymentInProgress}
                    onClick={async () => {
                      if (!selectedPlan) return;

                      setLoading(true);

                      try {
                        await handleInitPayment();
                      } catch (error) {
                        console.error(error);
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className={`h-11 flex-1 rounded-xl text-sm font-semibold transition ${
                      selectedPlan
                        ? "bg-[#296BE1] text-white hover:bg-[#2158bc]"
                        : "bg-slate-200 text-slate-400 cursor-not-allowed"
                    }`}
                  >
                    {paymentInProgress ? "Payment in progress..." : loading ? "Processing..." : "Pay & Continue"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
