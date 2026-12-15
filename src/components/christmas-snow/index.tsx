import "./snow.css";

const flakes = Array.from({ length: 48 }, (_, index) => ({
  left: `${(index * 37 + 7) % 100}%`,
  size: 3 + ((index * 5) % 6),
  duration: `${12 + ((index * 11) % 13)}s`,
  delay: `-${(index * 13) % 27}s`,
}));

export default function ChristmasSnow() {
  return (
    <div className="christmas-snow" aria-hidden="true">
      {flakes.map(({ left, size, duration, delay }) => (
        <span
          key={left}
          style={{ left, width: size, height: size, animationDuration: duration, animationDelay: delay }}
        />
      ))}
    </div>
  );
}
