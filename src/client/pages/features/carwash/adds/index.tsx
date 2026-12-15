import { ArrowRight, BrushCleaning, Droplets } from "lucide-react";
import washImage from "@/assets/wash.png";

export default function CarwashCare() {
  return (
    <section aria-labelledby="carwash-care-title" className="relative overflow-hidden bg-[#020408] py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 top-0 h-96 w-96 rounded-full bg-blue-700/20 blur-[110px]" />

      <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-5 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:px-12">
        <div className="order-2 overflow-hidden rounded-[28px] border border-white/10 bg-slate-900 p-2 shadow-2xl lg:order-1">
          <img
            src={washImage}
            alt="A car being rinsed with a handheld wash wand"
            loading="lazy"
            className="aspect-[4/3] w-full rounded-[20px] object-cover"
          />
        </div>

        <div className="order-1 lg:order-2">
          <h2 id="carwash-care-title" className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Exterior wash and <span className="text-blue-300">interior vacuuming</span>
          </h2>
          <p className="mt-4 max-w-lg leading-7 text-slate-300">
            Bring your car to KVK Arena for a wash, a cabin vacuum, or both.
          </p>

          <ul className="mt-7 grid gap-3 sm:grid-cols-2">
            <li className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <Droplets aria-hidden="true" className="mb-3 text-blue-300" size={22} />
              <h3 className="font-semibold text-white">Car wash</h3>
              <p className="mt-1 text-sm leading-6 text-slate-300">Wash away dust and road grime from the exterior.</p>
            </li>
            <li className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <BrushCleaning aria-hidden="true" className="mb-3 text-blue-300" size={22} />
              <h3 className="font-semibold text-white">Car vacuum</h3>
              <p className="mt-1 text-sm leading-6 text-slate-300">Clear dust and loose debris from seats, carpets, and floor mats.</p>
            </li>
          </ul>

          <a href="#pricing" className="mt-7 inline-flex min-h-14 items-center justify-center gap-3 rounded-full border border-blue-300/60 bg-slate-950 px-6 py-3.5 text-center font-bold text-white shadow-[0_8px_26px_rgba(59,130,246,0.28)] transition-colors hover:border-blue-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-300 sm:px-8">
            View wash and vacuum prices <ArrowRight aria-hidden="true" size={17} />
          </a>
        </div>
      </div>
    </section>
  );
}
