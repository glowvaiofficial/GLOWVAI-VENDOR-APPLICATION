/**
 * KYC documents: PAN card, GST certificate, Shop licence and Bank proof. Lists what is uploaded,
 * what is missing and what GlowVai's team asked for again, and uploads one file at a time with
 * POST /api/vendor/documents (JPG, PNG, WebP or PDF, up to 300 KB, sent as a data URL).
 * Used by the application status screen and by Verification.
 * File: mobile/src/features/onboarding/DocumentsPanel.tsx
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { friendlyError } from '../../services/vendorApi/http';
import { portalApi } from '../../services/vendorApi/portal';
import {
  documentFileError,
  documentMime,
  documentRows,
  formatFileSize,
  type DocumentKey,
  type DocumentRow,
  type DocumentSummary,
} from '../../services/vendorApi/vendorGapRules';
import { FontFamily } from '../../theme/typography';
import { Banner, Button, SellerColors as C, S } from './kit';

/** Reads a picked file as a data URL (works for file:, content: and blob: URIs). */
function readAsDataUrl(uri: string): Promise<string> {
  return fetch(uri)
    .then(res => res.blob())
    .then(
      blob =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('read failed'));
          reader.onloadend = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('read failed')));
          reader.readAsDataURL(blob);
        }),
    );
}

const fmtDay = (ms: number) => (ms ? new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '');

export default function DocumentsPanel({
  requested,
  disabled,
  onChanged,
  onRows,
}: {
  /** Document names the team asked for (from /me), shown as "Upload again". */
  requested?: string[];
  /** Read-only (for example a suspended store). */
  disabled?: boolean;
  /** Called after an upload so the caller can refresh the store status. */
  onChanged?: () => void;
  /** Reports the rows whenever they change, so the status above can agree with them. */
  onRows?: (rows: DocumentRow[]) => void;
}) {
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [asked, setAsked] = useState<string[]>(requested ?? []);
  const [loadError, setLoadError] = useState('');
  const [busyKey, setBusyKey] = useState<DocumentKey | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  // Guards against a double tap starting two uploads.
  const uploading = useRef(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await portalApi.documents();
      setDocs(res.documents);
      setAsked(res.requested);
    } catch (err) {
      setLoadError(friendlyError(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pick = async (row: DocumentRow) => {
    if (uploading.current || disabled) return;
    uploading.current = true;
    setMessage(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.length) return;
      const file = res.assets[0];
      const problem = documentFileError(file.mimeType, file.size);
      if (problem) {
        setMessage({ tone: 'error', text: problem });
        return;
      }
      setBusyKey(row.key);
      const dataUrl = await readAsDataUrl(file.uri);
      // Some pickers leave the mime type out of the data URL: put the checked one in.
      const body = dataUrl.replace(/^data:[^;,]*/, `data:${documentMime(file.mimeType)}`);
      const out = await portalApi.uploadDocument(row.key, body);
      setDocs(out.documents);
      setAsked(prev => (out.resubmitted ? [] : prev));
      setMessage({
        tone: 'success',
        text: out.resubmitted ? `${row.label} uploaded. Everything we asked for is in, so your application is back in review.` : `${row.label} uploaded.`,
      });
      onChanged?.();
      void load();
    } catch (err) {
      setMessage({ tone: 'error', text: `Not uploaded. ${friendlyError(err)}` });
    } finally {
      uploading.current = false;
      setBusyKey(null);
    }
  };

  const rows = documentRows(docs ?? [], asked);
  const anyAsked = rows.some(r => r.requested);
  useEffect(() => {
    if (docs) onRows?.(rows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs, asked]);

  return (
    <View style={{ gap: S.sm }}>
      {loadError && !docs ? (
        <Banner tone="warning" title="Could not load your documents" message={loadError}>
          <View style={{ flexDirection: 'row', marginTop: S.sm }}>
            <Button label="Try again" variant="secondary" compact onPress={() => void load()} />
          </View>
        </Banner>
      ) : null}
      {anyAsked ? <Text style={st.hint}>Our team asked you to upload the documents marked below again.</Text> : null}
      {rows.map(row => {
        const done = row.status === 'uploaded';
        const flagged = row.status === 'reupload';
        return (
          <View key={row.key} style={st.row}>
            <Ionicons
              name={done ? 'checkmark-circle' : flagged ? 'alert-circle' : 'ellipse-outline'}
              size={22}
              color={done ? C.successText : flagged ? C.warningText : C.textMuted}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.label}>{row.label}</Text>
              <Text style={st.meta}>
                {row.uploaded
                  ? `${row.uploaded.uploadedAt ? `Uploaded ${fmtDay(row.uploaded.uploadedAt)}` : 'Uploaded'}${row.uploaded.size ? ` · ${formatFileSize(row.uploaded.size)}` : ''}${flagged ? ' · upload again' : ''}`
                  : flagged
                    ? 'Requested by our team'
                    : 'Not uploaded yet'}
              </Text>
            </View>
            {!disabled ? (
              <Button
                label={row.uploaded ? 'Replace' : 'Upload'}
                variant={flagged || !row.uploaded ? 'primary' : 'secondary'}
                compact
                loading={busyKey === row.key}
                disabled={busyKey !== null && busyKey !== row.key}
                onPress={() => void pick(row)}
                accessibilityLabel={`${row.uploaded ? 'Replace' : 'Upload'} ${row.label}`}
              />
            ) : null}
          </View>
        );
      })}
      <Text style={st.hint}>JPG, PNG, WebP or PDF, up to 300 KB each. Take a clear photo and keep the file small.</Text>
      {message ? <Banner tone={message.tone} message={message.text} /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 48 },
  label: { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 20, color: C.textPrimary },
  meta: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: C.textMuted },
  hint: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: C.textMuted },
});
