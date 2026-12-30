// "Send login details by email" — Add User and both bulk uploads. Ticked by
// default; unticked, the account is created and nothing is mailed. The details
// can be mailed later with Send Credentials (User Management bulk bar).
export function SendLoginMailCheckbox({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex items-start gap-2 text-left ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        className="mt-0.5 h-4 w-4 flex-shrink-0 accent-brand"
      />
      <span className="min-w-0">
        <span className="block text-xs font-medium text-heading">Send login details by email</span>
        <span className="block text-2xs text-subtle">
          {checked
            ? "The login email and password will be mailed."
            : "No email now. You can send it later with Send Credentials."}
        </span>
      </span>
    </label>
  );
}
