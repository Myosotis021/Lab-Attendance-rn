import React from 'react';
import { Stack } from 'expo-router';
import { ManageLabsScreen } from '../screens/ManageLabsScreen';

export default function ManageLabsRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Kelola Laboratorium' }} />
      <ManageLabsScreen />
    </>
  );
}
