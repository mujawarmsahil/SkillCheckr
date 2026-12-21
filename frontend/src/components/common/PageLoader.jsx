export default function PageLoader() {
  return (
    <div className="min-h-[50vh] w-full flex items-center justify-center" role="status" aria-label="Loading">
      <div className="w-10 h-10 rounded-full border-4 border-orange-200 border-t-orange-500 animate-spin" />
    </div>
  );
}
