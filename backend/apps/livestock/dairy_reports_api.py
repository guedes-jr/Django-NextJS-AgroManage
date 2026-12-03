"""HTTP boundary of Pecuária leiteira › Relatórios."""
from rest_framework.response import Response
from rest_framework.views import APIView

from .cattle_views import CattlePermission
from . import dairy_reports


class DairyReportView(APIView):
    permission_classes = [CattlePermission]

    def get(self, request, tab):
        return Response(dairy_reports.report(request.user, tab, request.query_params))

    def post(self, request, tab):
        # Only the "Custo do leite" tab stores something: the monthly costs the system does not record.
        if tab != "custo":
            from rest_framework.exceptions import MethodNotAllowed
            raise MethodNotAllowed("POST")
        values = dairy_reports.CostInput(data=request.data)
        values.is_valid(raise_exception=True)
        return Response(dairy_reports.save_costs(request.user, values.validated_data))
