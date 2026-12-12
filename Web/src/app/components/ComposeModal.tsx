"use client";
import React, { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import { useModals } from "@/context/ModalContext";
import CreatePost from "./CreatePost";

export default function ComposeModal() {
    const { activeModal, closeModal } = useModals();

    useEffect(() => {
        if (activeModal !== "compose") return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") closeModal();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [activeModal, closeModal]);

    if (activeModal !== "compose") return null;

    return (
        <AnimatePresence>
            <div
                className="fixed inset-0 z-[100] flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label="New post composer"
            >
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={closeModal}
                    className="absolute inset-0 bg-black/75 backdrop-blur-sm"
                />

                <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 10 }}
                    className="relative w-full max-w-xl bg-[#111113] border border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden"
                >
                    <div className="p-5 space-y-3">
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                New Post
                            </span>
                            <button
                                type="button"
                                onClick={closeModal}
                                aria-label="Close composer"
                                className="p-1 text-zinc-500 hover:text-white rounded-md transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <CreatePost initialExpanded compactHeader onSuccess={closeModal} onCancel={closeModal} />
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
