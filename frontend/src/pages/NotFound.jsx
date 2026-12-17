import { Link } from "react-router-dom";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="max-w-md mx-auto text-center py-16">
      <Compass size={36} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
      <h1 className="text-lg font-bold text-gray-900 dark:text-white">Page not found</h1>
      <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">There is nothing at this address.</p>
      <Link
        to="/"
        className="inline-block mt-4 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
      >
        Back to the dashboard
      </Link>
    </div>
  );
}
