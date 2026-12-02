import React from 'react';
import { Stack } from 'expo-router';
import { BulkInsertScreen } from '../screens/BulkInsertScreen';

export default function BulkInsertRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Bulk Insert Data' }} />
      <BulkInsertScreen />
    </>
  );
}
