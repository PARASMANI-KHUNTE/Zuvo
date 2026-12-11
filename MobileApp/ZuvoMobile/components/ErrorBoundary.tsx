import React, { Component, ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ZuvoTheme } from '@/constants/theme';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected error occurred' };
  }

  componentDidCatch(error: Error) {
    console.error('Mobile ErrorBoundary caught:', error);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Ionicons name="warning-outline" size={44} color={ZuvoTheme.danger} />
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.subtitle}>{this.state.message}</Text>
          <TouchableOpacity style={styles.btn} onPress={this.handleReset}>
            <Text style={styles.btnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ZuvoTheme.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  title: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: '700' },
  subtitle: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center' },
  btn: {
    marginTop: 8,
    backgroundColor: ZuvoTheme.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 13 },
});
