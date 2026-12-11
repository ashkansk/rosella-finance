interface PlaceholderPageProps {
  title: string;
  description: string;
}

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{title}</h1>
      </div>
      <div className="rounded-lg border border-neutral-200 bg-white p-6">
        <p className="text-sm leading-6 text-neutral-600">{description}</p>
        <p className="mt-2 text-xs text-neutral-400">این بخش در فازهای بعدی پیاده‌سازی می‌شود.</p>
      </div>
    </div>
  );
}
