"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import { Button } from "./Button";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  variant?: "default" | "reproduction";
}

export function Modal({ isOpen, onClose, title, description, children, footer, maxWidth = "max-w-2xl", variant = "default" }: ModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => { document.body.style.overflow = "unset"; }
  }, [isOpen]);

  if (!mounted) return null;

  if (variant === "reproduction") return isOpen ? createPortal(
    <div className="repro-modal-overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="repro-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="repro-modal-header">
          <div><div className="repro-modal-title">{title}</div>{description && <div className="repro-modal-subtitle">{description}</div>}</div>
          <button type="button" className="repro-modal-close" aria-label="Fechar" onClick={onClose}><X size={16}/></button>
        </div>
        <div className="repro-modal-body">{children}</div>
        {footer && <div className="repro-modal-footer">{footer}</div>}
      </div>
    </div>, document.body) : null;

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="position-fixed top-0 start-0 w-100 h-100"
            style={{ 
              background: "rgba(0, 0, 0, 0.4)", 
              backdropFilter: "blur(4px)",
              zIndex: 9998 
            }}
            onClick={onClose}
          />
          <div className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-2 p-md-4 pe-none" style={{ zIndex: 9999 }}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: "spring", stiffness: 300, damping: 25 }}
              className={`${maxWidth} mx-auto w-100 pe-auto`}
            >
              <div role="dialog" aria-modal="true" aria-label={title || "Janela de diálogo"} className="dashboard-card overflow-hidden shadow-lg border border-border" style={{ maxHeight: "calc(100dvh - 2rem)", display: "flex", flexDirection: "column" }}>
                
                {(title || description) && (
                  <div className="py-2 px-3 py-md-3 px-md-4 border-bottom border-border d-flex justify-content-between align-items-center" style={{ background: "color-mix(in srgb, var(--primary) 10%, var(--card))" }}>
                    <div>
                      {title && <h2 className="fw-bold mb-1" style={{ fontSize: "1.25rem", color: "var(--foreground)" }}>{title}</h2>}
                      {description && <p className="text-muted-foreground small mb-0">{description}</p>}
                    </div>
                    <Button variant="outline-secondary" className="p-2 ms-4 border-0 hover-bg-border rounded-circle" onClick={onClose}>
                      <X size={20} />
                    </Button>
                  </div>
                )}
                
                <div className="p-0 overflow-auto flex-grow-1" style={{ backgroundColor: "var(--background)" }}>
                  {children}
                </div>
                
                {footer && (
                  <div className="p-3 p-md-4 border-top border-border d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3" style={{ background: "var(--background)" }}>
                    {footer}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );

  return createPortal(modalContent, document.body);
}
