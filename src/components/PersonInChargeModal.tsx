import { useState, type FormEvent } from 'react';
import { UserPlus, Pencil, Check, X, Users } from 'lucide-react';
import { upsertStaffOfficer } from '../lib/personInCharge';
import type { StaffOfficer } from '../types/document';

interface PersonInChargeModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffOfficers: StaffOfficer[];
  activeStaff: StaffOfficer;
  onSaveStaffList: (updatedList: StaffOfficer[], savedOfficer: StaffOfficer) => void;
  onSelectActiveStaff: (officer: StaffOfficer) => void;
}

export function PersonInChargeModal({
  isOpen,
  onClose,
  staffOfficers,
  activeStaff,
  onSaveStaffList,
  onSelectActiveStaff,
}: PersonInChargeModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [office, setOffice] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  function startAddNew() {
    setEditingId(null);
    setName('');
    setRole('');
    setOffice('');
    setError('');
  }

  function startEdit(officer: StaffOfficer) {
    setEditingId(officer.id);
    setName(officer.name);
    setRole(officer.role);
    setOffice(officer.office);
    setError('');
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const { updatedList, savedOfficer } = upsertStaffOfficer(staffOfficers, {
        id: editingId ?? undefined,
        name,
        role,
        office,
      });
      onSaveStaffList(updatedList, savedOfficer);
      startAddNew();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save person in charge.'
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pic-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-slate-700" aria-hidden="true" />
            <div>
              <h2 id="pic-modal-title" className="text-lg font-bold text-slate-900">
                Persons in Charge Directory
              </h2>
              <p className="text-xs text-slate-500">
                Add new internal officers or modify existing personnel details
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close persons in charge directory"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Add / Modify Form */}
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingId ? 'Modify Person in Charge' : 'Add New Person in Charge'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={startAddNew}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="pic-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Full Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="pic-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Elena G. Navarro"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="pic-role"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Role / Designation <span className="text-rose-600">*</span>
                </label>
                <input
                  id="pic-role"
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g., Records Officer II"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="pic-office"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Office / Division <span className="text-rose-600">*</span>
                </label>
                <input
                  id="pic-office"
                  type="text"
                  value={office}
                  onChange={(e) => setOffice(e.target.value)}
                  placeholder="e.g., Finance Division"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {editingId ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save Changes</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Person in Charge</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Existing Staff List */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Registered Internal Officers ({staffOfficers.length})
            </h3>
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {staffOfficers.map((officer) => {
                const isActive = officer.id === activeStaff.id;
                return (
                  <li
                    key={officer.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-white"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <span>{officer.name}</span>
                        {isActive && (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            · Active Session
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {officer.role} · {officer.office}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSelectActiveStaff(officer)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                        >
                          Set Active
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(officer)}
                        aria-label={`Modify ${officer.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Modify</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
