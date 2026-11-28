import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS } from '../theme/tokens';

/**
 * Render inline **bold** and `code` spans cleanly without heavy markdown dependencies.
 */
function InlineMarkdown({ text, baseStyle }) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <Text key={`b-${keyIdx++}`} style={styles.bold}>
          {token.slice(2, -2)}
        </Text>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <Text key={`c-${keyIdx++}`} style={styles.inlineCode}>
          {token.slice(1, -1)}
        </Text>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return (
    <Text selectable style={baseStyle}>
      {parts.length > 0 ? parts : text}
    </Text>
  );
}

/**
 * Lightweight Markdown renderer supporting headings, bullets, numbered lists, bold, and code blocks.
 */
export default function MarkdownText({ content = '' }) {
  const blocks = [];
  const lines = String(content).split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: 'code', text: codeLines.join('\n') });
      i += 1;
      continue;
    }

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      const level = trimmed.startsWith('### ') ? 3 : trimmed.startsWith('## ') ? 2 : 1;
      blocks.push({
        type: 'heading',
        level,
        text: trimmed.replace(/^#{1,3}\s+/, ''),
      });
      i += 1;
      continue;
    }

    const bulletMatch = trimmed.match(/^([-*•])\s+(.*)$/);
    if (bulletMatch) {
      blocks.push({ type: 'bullet', text: bulletMatch[2] });
      i += 1;
      continue;
    }

    const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
    if (numMatch) {
      blocks.push({ type: 'ordered', marker: numMatch[1], text: numMatch[2] });
      i += 1;
      continue;
    }

    blocks.push({ type: 'paragraph', text: trimmed });
    i += 1;
  }

  return (
    <View style={styles.container}>
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return (
            <View key={`blk-${idx}`} style={styles.codeBlock}>
              <Text selectable style={styles.codeBlockText}>
                {block.text}
              </Text>
            </View>
          );
        }

        if (block.type === 'heading') {
          return (
            <InlineMarkdown
              key={`blk-${idx}`}
              text={block.text}
              baseStyle={[
                styles.heading,
                block.level === 1 && styles.h1,
                block.level === 3 && styles.h3,
              ]}
            />
          );
        }

        if (block.type === 'bullet') {
          return (
            <View key={`blk-${idx}`} style={styles.listRow}>
              <View style={styles.bulletDot} />
              <View style={styles.listBody}>
                <InlineMarkdown text={block.text} baseStyle={styles.paragraph} />
              </View>
            </View>
          );
        }

        if (block.type === 'ordered') {
          return (
            <View key={`blk-${idx}`} style={styles.listRow}>
              <Text style={styles.orderedMarker}>{block.marker}</Text>
              <View style={styles.listBody}>
                <InlineMarkdown text={block.text} baseStyle={styles.paragraph} />
              </View>
            </View>
          );
        }

        return (
          <InlineMarkdown
            key={`blk-${idx}`}
            text={block.text}
            baseStyle={styles.paragraph}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  paragraph: {
    color: COLORS.textPrimary,
    fontSize: 14,
    lineHeight: 21,
  },
  heading: {
    color: COLORS.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
    marginTop: 4,
  },
  h1: {
    fontSize: 17,
  },
  h3: {
    fontSize: 14.5,
    color: COLORS.accentCyan,
  },
  bold: {
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  inlineCode: {
    fontFamily: 'monospace',
    fontSize: 12.5,
    color: COLORS.accentCyan,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  codeBlock: {
    backgroundColor: 'rgba(6, 6, 8, 0.72)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: RADIUS.sm,
    padding: 10,
    marginVertical: 2,
  },
  codeBlockText: {
    fontFamily: 'monospace',
    fontSize: 12,
    lineHeight: 18,
    color: '#E2E8F0',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingLeft: 2,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.warmBronze,
    marginTop: 8,
  },
  orderedMarker: {
    color: COLORS.accentCyan,
    fontSize: 13.5,
    fontWeight: '700',
    minWidth: 18,
    lineHeight: 21,
  },
  listBody: {
    flex: 1,
  },
});
