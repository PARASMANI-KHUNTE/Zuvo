import React from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { ZuvoTheme } from '@/constants/theme';

interface MarkdownProps {
  content?: string | null;
}

const INLINE_PATTERN =
  /(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))|(~~([^~]+)~~)/g;

const isBlockStart = (line: string) =>
  /^\s*$/.test(line) ||
  /^\s*```/.test(line) ||
  /^(#{1,6})\s+/.test(line) ||
  /^\s*>\s?/.test(line) ||
  /^\s*([-*+]|\d+\.)\s+/.test(line) ||
  /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/.test(line) ||
  /^\s*([-*_])\1{2,}\s*$/.test(line);

const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  INLINE_PATTERN.lastIndex = 0;
  while ((match = INLINE_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-inline-${index++}`;

    if (match[2] !== undefined) {
      nodes.push(<Text key={key} style={styles.bold}>{match[2]}</Text>);
    } else if (match[4] !== undefined) {
      nodes.push(<Text key={key} style={styles.italic}>{match[4]}</Text>);
    } else if (match[6] !== undefined) {
      nodes.push(<Text key={key} style={styles.code}>{match[6]}</Text>);
    } else if (match[8] !== undefined && match[9] !== undefined) {
      const url = match[9];
      nodes.push(
        <Text
          key={key}
          style={styles.link}
          onPress={() => {
            if (!/^(https?:|mailto:)/i.test(url.trim())) return;
            Linking.openURL(url.trim()).catch(() => {
              // Ignore malformed or unsupported links.
            });
          }}
        >
          {match[8]}
        </Text>
      );
    } else if (match[11] !== undefined) {
      nodes.push(<Text key={key} style={styles.strike}>{match[11]}</Text>);
    }

    lastIndex = INLINE_PATTERN.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
};

/**
 * Small dependency-free markdown renderer covering the subset Zuvo posts use:
 * headings, paragraphs, emphasis, inline code, links, images, quotes, lists,
 * fenced code blocks and horizontal rules.
 */
export default function Markdown({ content }: MarkdownProps) {
  if (!content || !content.trim()) {
    return null;
  }

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = line.match(/^\s*```(\w*)\s*$/);
    if (fence) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <View key={`code-${i}`} style={styles.codeBlock}>
          <Text style={styles.codeBlockText}>{codeLines.join('\n')}</Text>
        </View>
      );
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push(<View key={`hr-${i}`} style={styles.hr} />);
      i += 1;
      continue;
    }

    // Heading
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      blocks.push(
        <Text
          key={`heading-${i}`}
          style={[
            styles.heading,
            level === 1 ? styles.heading1 : level === 2 ? styles.heading2 : styles.heading3,
          ]}
        >
          {renderInline(heading[2], `heading-${i}`)}
        </Text>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <View key={`quote-${i}`} style={styles.quote}>
          <Text style={styles.quoteText}>{renderInline(quoteLines.join('\n'), `quote-${i}`)}</Text>
        </View>
      );
      continue;
    }

    // Lists
    const listItem = line.match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
    if (listItem) {
      const ordered = /\d+\./.test(listItem[1]);
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i].match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
        if (!current) break;
        items.push(current[2]);
        i += 1;
      }
      blocks.push(
        <View key={`list-${i}`} style={styles.list}>
          {items.map((item, itemIndex) => (
            <View key={`list-${i}-${itemIndex}`} style={styles.listRow}>
              <Text style={styles.listMarker}>{ordered ? `${itemIndex + 1}.` : '•'}</Text>
              <Text style={styles.listText}>{renderInline(item, `list-${i}-${itemIndex}`)}</Text>
            </View>
          ))}
        </View>
      );
      continue;
    }

    // Standalone image
    const image = line.match(/^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/);
    if (image) {
      blocks.push(
        <Image
          key={`image-${i}`}
          source={{ uri: image[2] }}
          style={styles.image}
          resizeMode="cover"
          accessibilityLabel={image[1] || 'Post image'}
        />
      );
      i += 1;
      continue;
    }

    // Paragraph (consume consecutive inline lines)
    const paragraphLines: string[] = [line];
    i += 1;
    while (i < lines.length && !isBlockStart(lines[i])) {
      paragraphLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <Text key={`paragraph-${i}`} style={styles.paragraph}>
        {renderInline(paragraphLines.join('\n'), `paragraph-${i}`)}
      </Text>
    );
  }

  return <View style={styles.container}>{blocks}</View>;
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  paragraph: {
    color: ZuvoTheme.accent,
    fontSize: 16,
    lineHeight: 25,
  },
  heading: {
    color: ZuvoTheme.primary,
    fontWeight: '700',
  },
  heading1: {
    fontSize: 26,
    lineHeight: 32,
  },
  heading2: {
    fontSize: 22,
    lineHeight: 28,
  },
  heading3: {
    fontSize: 18,
    lineHeight: 24,
  },
  bold: {
    fontWeight: '700',
    color: ZuvoTheme.primary,
  },
  italic: {
    fontStyle: 'italic',
  },
  strike: {
    textDecorationLine: 'line-through',
    color: ZuvoTheme.secondary,
  },
  code: {
    fontFamily: 'monospace',
    backgroundColor: ZuvoTheme.surfaceElevated,
    color: ZuvoTheme.accent,
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  link: {
    color: ZuvoTheme.primary,
    textDecorationLine: 'underline',
  },
  codeBlock: {
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    borderRadius: 12,
    padding: 14,
  },
  codeBlockText: {
    color: ZuvoTheme.accent,
    fontFamily: 'monospace',
    fontSize: 13,
    lineHeight: 20,
  },
  quote: {
    borderLeftWidth: 3,
    borderLeftColor: ZuvoTheme.primary,
    paddingLeft: 12,
    paddingVertical: 4,
  },
  quoteText: {
    color: ZuvoTheme.secondary,
    fontSize: 15,
    lineHeight: 23,
    fontStyle: 'italic',
  },
  list: {
    gap: 6,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  listMarker: {
    color: ZuvoTheme.primary,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    minWidth: 16,
  },
  listText: {
    flex: 1,
    color: ZuvoTheme.accent,
    fontSize: 16,
    lineHeight: 24,
  },
  hr: {
    height: 1,
    backgroundColor: ZuvoTheme.borderStrong,
    marginVertical: 4,
  },
  image: {
    width: '100%',
    height: 220,
    borderRadius: 14,
    backgroundColor: ZuvoTheme.surfaceSubtle,
  },
});
