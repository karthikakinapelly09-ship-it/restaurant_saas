import type { TableDto } from '@restaurant-saas/shared';
import { Download, Edit2, Plus, Printer, QrCode, RefreshCw, Trash2 } from 'lucide-react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';
import {
  createTableApi,
  deleteTableApi,
  listTablesApi,
  regenerateTableQrApi,
  updateTableApi,
} from '../services/tablesService';

export function AdminTablesPage() {
  const { restaurant } = useAuth();
  const { notify } = useToast();

  const [tables, setTables] = useState<TableDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit modal state
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<TableDto | null>(null);
  const [tableNumber, setTableNumber] = useState('');
  const [capacity, setCapacity] = useState('4');
  const [isActive, setIsActive] = useState(true);
  const [savingTable, setSavingTable] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // QR modal state
  const [qrModalTable, setQrModalTable] = useState<TableDto | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [confirmRegenerateTable, setConfirmRegenerateTable] = useState<TableDto | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  // Delete state
  const [deletingTable, setDeletingTable] = useState<TableDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTables = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listTablesApi(true);
      setTables(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load tables.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTables();
  }, [loadTables]);

  const buildCustomerMenuUrl = (qrToken: string) => {
    return `${window.location.origin}/menu/${encodeURIComponent(qrToken)}`;
  };

  useEffect(() => {
    if (!qrModalTable) {
      setQrDataUrl(null);
      return;
    }

    let cancelled = false;
    const targetUrl = `${window.location.origin}/menu/${encodeURIComponent(qrModalTable.qrToken)}`;
    QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1f2421', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [qrModalTable]);

  const openAddTable = () => {
    setEditingTable(null);
    setTableNumber('');
    setCapacity('4');
    setIsActive(true);
    setFormError(null);
    setTableModalOpen(true);
  };

  const openEditTable = (table: TableDto) => {
    setEditingTable(table);
    setTableNumber(table.tableNumber);
    setCapacity(String(table.capacity));
    setIsActive(table.isActive);
    setFormError(null);
    setTableModalOpen(true);
  };

  const handleSaveTable = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingTable(true);
    setFormError(null);

    try {
      const payload = {
        tableNumber: tableNumber.trim(),
        capacity: Number.parseInt(capacity, 10),
        isActive,
      };

      if (editingTable) {
        await updateTableApi(editingTable.id, payload);
        notify({ tone: 'success', title: `Table ${payload.tableNumber} updated` });
      } else {
        await createTableApi(payload);
        notify({ tone: 'success', title: `Table ${payload.tableNumber} created` });
      }
      setTableModalOpen(false);
      await loadTables();
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Unable to save table.');
    } finally {
      setSavingTable(false);
    }
  };

  const handleToggleTableActive = async (table: TableDto) => {
    try {
      const updated = await updateTableApi(table.id, { isActive: !table.isActive });
      setTables((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      notify({
        tone: 'success',
        title: `Table ${updated.tableNumber} ${updated.isActive ? 'activated' : 'deactivated'}`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Failed to update table',
        message: err instanceof ApiClientError ? err.message : 'Request failed.',
      });
    }
  };

  const handleConfirmRegenerateQr = async () => {
    if (!confirmRegenerateTable) {
      return;
    }
    setRegenerating(true);
    try {
      const updated = await regenerateTableQrApi(confirmRegenerateTable.id);
      setTables((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (qrModalTable?.id === updated.id) {
        setQrModalTable(updated);
      }
      notify({
        tone: 'success',
        title: `QR code regenerated for Table ${updated.tableNumber}`,
        message: 'The previous QR code has been deactivated.',
      });
      setConfirmRegenerateTable(null);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'QR regeneration failed',
        message: err instanceof ApiClientError ? err.message : 'Request failed.',
      });
    } finally {
      setRegenerating(false);
    }
  };

  const handleConfirmDeleteTable = async () => {
    if (!deletingTable) {
      return;
    }
    setDeleting(true);
    try {
      await deleteTableApi(deletingTable.id);
      notify({ tone: 'success', title: `Table ${deletingTable.tableNumber} deleted` });
      setDeletingTable(null);
      await loadTables();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Cannot delete table',
        message: err instanceof ApiClientError ? err.message : 'Delete failed.',
      });
      setDeletingTable(null);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading dining tables..." />;
  }

  if (error) {
    return (
      <ErrorState title="Unable to load tables" message={error} onRetry={() => void loadTables()} />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-charcoal">Tables &amp; QR Codes</h1>
          <p className="text-sm text-muted-ink">
            Manage tables for {restaurant?.name ?? 'your restaurant'}, print QR codes, and refresh
            table links anytime.
          </p>
        </div>

        <Button onClick={openAddTable}>
          <Plus className="h-4 w-4" />
          Add Table
        </Button>
      </div>

      {tables.length === 0 ? (
        <EmptyState
          title="No tables configured"
          description="Create your first dining table to generate a customer ordering QR code."
          action={
            <Button onClick={openAddTable}>
              <Plus className="h-4 w-4" />
              Add Table
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((table) => (
            <article
              key={table.id}
              className="flex flex-col justify-between rounded-2xl border border-warm-border bg-card p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-charcoal">
                      Table {table.tableNumber}
                    </h2>
                    <p className="text-xs text-muted-ink">Capacity: {table.capacity} seats</p>
                  </div>
                  <StatusBadge
                    label={table.isActive ? 'Active' : 'Inactive'}
                    tone={table.isActive ? 'forest' : 'neutral'}
                  />
                </div>

                <p className="mt-3 truncate rounded-lg border border-warm-border bg-muted-surface/50 px-2.5 py-1.5 font-mono text-xs text-muted-ink">
                  {table.qrToken}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-warm-border pt-3">
                <Button size="sm" onClick={() => setQrModalTable(table)}>
                  <QrCode className="h-3.5 w-3.5" />
                  View QR
                </Button>

                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleToggleTableActive(table)}
                  >
                    {table.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                  <button
                    type="button"
                    aria-label={`Edit Table ${table.tableNumber}`}
                    onClick={() => openEditTable(table)}
                    className="rounded-lg p-1.5 text-muted-ink hover:bg-muted-surface hover:text-charcoal"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete Table ${table.tableNumber}`}
                    onClick={() => setDeletingTable(table)}
                    className="rounded-lg p-1.5 text-muted-ink hover:bg-crimson-soft hover:text-crimson"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
        title={editingTable ? `Edit Table ${editingTable.tableNumber}` : 'Add Table'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveTable} className="space-y-4">
          <Input
            label="Table Number / Label"
            required
            placeholder="e.g. 01 or P1"
            value={tableNumber}
            onChange={(e) => setTableNumber(e.target.value)}
          />
          <Input
            label="Seating Capacity"
            type="number"
            min={1}
            max={100}
            required
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-charcoal">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-terracotta"
            />
            Table is active
          </label>

          {formError ? (
            <p role="alert" className="text-xs font-medium text-crimson">
              {formError}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setTableModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={savingTable}>
              {editingTable ? 'Save Table' : 'Create Table'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(qrModalTable)}
        onClose={() => setQrModalTable(null)}
        title={qrModalTable ? `Table ${qrModalTable.tableNumber} QR Code` : ''}
        description={restaurant?.name}
        maxWidthClass="max-w-md"
      >
        {qrModalTable ? (
          <div className="space-y-4 text-center">
            {qrDataUrl ? (
              <div className="mx-auto inline-block rounded-2xl border border-warm-border bg-white p-4">
                <img
                  src={qrDataUrl}
                  alt={`QR Code for Table ${qrModalTable.tableNumber}`}
                  className="mx-auto h-60 w-60"
                />
                <p className="mt-2 text-sm font-semibold text-charcoal">
                  {restaurant?.name} — Table {qrModalTable.tableNumber}
                </p>
              </div>
            ) : (
              <LoadingState message="Rendering QR code..." />
            )}

            <p className="break-all rounded-lg border border-warm-border bg-muted-surface/60 px-3 py-2 font-mono text-xs text-muted-ink">
              {buildCustomerMenuUrl(qrModalTable.qrToken)}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {qrDataUrl ? (
                <a
                  href={qrDataUrl}
                  download={`table-${qrModalTable.tableNumber}-qr.png`}
                  className="inline-flex items-center gap-2 rounded-lg bg-terracotta px-4 py-2 text-sm font-medium text-white hover:bg-terracotta-hover"
                >
                  <Download className="h-4 w-4" />
                  Download PNG
                </a>
              ) : null}

              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>

              <Button variant="secondary" onClick={() => setConfirmRegenerateTable(qrModalTable)}>
                <RefreshCw className="h-4 w-4" />
                Refresh QR Code
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmRegenerateTable)}
        onClose={() => setConfirmRegenerateTable(null)}
        onConfirm={() => void handleConfirmRegenerateQr()}
        title={
          confirmRegenerateTable
            ? `Regenerate QR for Table ${confirmRegenerateTable.tableNumber}?`
            : 'Regenerate QR'
        }
        message="The existing QR code will stop working immediately. Make sure to print and replace the table sticker."
        confirmLabel="Refresh QR Code"
        isLoading={regenerating}
      />

      <ConfirmDialog
        open={Boolean(deletingTable)}
        onClose={() => setDeletingTable(null)}
        onConfirm={() => void handleConfirmDeleteTable()}
        title={deletingTable ? `Delete Table ${deletingTable.tableNumber}?` : 'Delete Table'}
        message="Tables with existing orders cannot be deleted; deactivate the table instead."
        confirmLabel="Delete Table"
        isLoading={deleting}
      />
    </div>
  );
}
