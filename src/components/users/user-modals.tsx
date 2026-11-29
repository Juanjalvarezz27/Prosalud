"use client";

import * as React from "react";
import { Button, Input, Modal, Select } from "@/src/components/ui";
import { notify } from "@/src/lib/notify";
import type { UserListItem } from "@/src/lib/users/queries";
import { isValidEmail, MIN_PASSWORD_LENGTH } from "@/src/lib/users/validation";

interface UserFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  user?: UserListItem | null;
  currentUserId: string;
  onClose: () => void;
  onSaved: () => void;
}

// Modal unificado para crear o editar usuario (incluye cambio opcional de contraseña)
export function UserFormModal({
  open,
  mode,
  user,
  currentUserId,
  onClose,
  onSaved,
}: UserFormModalProps) {
  const [name, setName] = React.useState(mode === "edit" && user ? user.name : "");
  const [email, setEmail] = React.useState(mode === "edit" && user ? user.email : "");
  const [role, setRole] = React.useState<"ADMIN" | "TRABAJADOR">(
    mode === "edit" && user ? user.role : "TRABAJADOR"
  );
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  function validate(): boolean {
    const next: Record<string, string> = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      next.name = "El nombre debe tener entre 2 y 100 caracteres.";
    }
    if (!isValidEmail(trimmedEmail)) {
      next.email = "Ingresa un correo electrónico válido.";
    }
    if (mode === "create" && password.length < MIN_PASSWORD_LENGTH) {
      next.password = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    }
    if (mode === "edit" && password.length > 0 && password.length < MIN_PASSWORD_LENGTH) {
      next.password = `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      const url = mode === "create" ? "/api/users" : `/api/users/${user?.id}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const payload =
        mode === "create"
          ? { name: name.trim(), email: email.trim(), role, password }
          : {
              action: "profile",
              name: name.trim(),
              email: email.trim(),
              role,
              ...(password.length > 0 ? { newPassword: password } : {}),
            };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => null)) as {
        error?: string;
        field?: string;
      } | null;

      if (!res.ok) {
        const msg = data?.error ?? "No se pudo guardar el usuario.";
        if (data?.field) {
          const mappedField = data.field === "newPassword" ? "password" : data.field;
          setErrors({ [mappedField]: msg });
        }
        notify.error(msg);
        return;
      }

      notify.success(
        mode === "create" ? "Usuario creado correctamente" : "Usuario actualizado"
      );
      onSaved();
      onClose();
    } catch {
      notify.error("Error de conexión. Intenta nuevamente.");
    } finally {
      setSubmitting(false);
    }
  }

  const isEditingSelf = mode === "edit" && user?.id === currentUserId;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "create" ? "Nuevo usuario" : "Editar usuario"}
      description={
        mode === "create"
          ? "Crea una cuenta para un administrador o trabajador."
          : "Actualiza los datos, rol o restablece la contraseña."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="user-form-modal"
            variant="primary"
            loading={submitting}
            loadingText="Guardando…"
          >
            {mode === "create" ? "Crear usuario" : "Guardar cambios"}
          </Button>
        </>
      }
    >
      <form id="user-form-modal" onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          label="Nombre completo"
          placeholder="Ej. María González"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (errors.name) setErrors((p) => ({ ...p, name: "" }));
          }}
          error={errors.name}
          disabled={submitting}
        />

        <Input
          label="Correo electrónico"
          type="email"
          inputMode="email"
          placeholder="correo@prosalud.local"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (errors.email) setErrors((p) => ({ ...p, email: "" }));
          }}
          error={errors.email}
          disabled={submitting}
        />

        <Select
          label="Rol"
          value={role}
          disabled={submitting || isEditingSelf}
          hint={
            isEditingSelf
              ? "No puedes cambiar tu propio rol de administrador."
              : undefined
          }
          onChange={(e) => setRole(e.target.value as "ADMIN" | "TRABAJADOR")}
          options={[
            { value: "TRABAJADOR", label: "Trabajador" },
            { value: "ADMIN", label: "Administrador" },
          ]}
        />

        <Input
          label={mode === "create" ? "Contraseña inicial" : "Nueva contraseña (opcional)"}
          type="password"
          placeholder="Mínimo 8 caracteres"
          hint={
            mode === "edit"
              ? "Déjalo vacío para mantener la contraseña actual."
              : undefined
          }
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) setErrors((p) => ({ ...p, password: "" }));
          }}
          error={errors.password}
          disabled={submitting}
        />
      </form>
    </Modal>
  );
}
