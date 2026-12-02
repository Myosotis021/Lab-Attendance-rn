import React from 'react';
import { Stack } from 'expo-router';
import { AslabDashboardScreen } from '../screens/AslabDashboardScreen';

export default function AslabDashboardRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Dashboard Aslab' }} />
      <AslabDashboardScreen />
    </>
  );
}
